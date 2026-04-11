import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { ResourceCard } from "../components/resource/ResourceCard";
import { RepoDeleteDialog } from "../components/repo/RepoDeleteDialog";
import { RepoPullDialog } from "../components/repo/RepoPullDialog";
import {
  useGetRepo, usePullRepo, useSwitchBranch, useDeleteRepo,
  useGetRepoBranches,
} from "../hooks/useRepos";
import { useResources } from "../hooks/useResources";
import { useAppStore } from "../stores/appStore";
import type { Category, Resource } from "../lib/types";

const CATEGORIES: { key: Category; label: string; color: string; icon: string }[] = [
  { key: "skill", label: "Skills", color: "text-purple-600", icon: "\u{1F9E9}" },
  { key: "agent", label: "Agents", color: "text-blue-600", icon: "\u{1F916}" },
  { key: "rule", label: "Rules", color: "text-green-600", icon: "\u{1F4CF}" },
  { key: "command", label: "Commands", color: "text-orange-600", icon: "\u{1F4CB}" },
];

function countByCategory(resources: Resource[], category: Category): number {
  return resources.filter((r) => r.category === category).length;
}

export function RepoPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);

  const { data: repo, isLoading } = useGetRepo(repoId ?? "");
  const { data: branches = [] } = useGetRepoBranches(repoId ?? "");
  const { data: resources = [] } = useResources("all");
  const repoResources = resources.filter((r) => r.repo_id === repoId);

  const pullMutation = usePullRepo();
  const switchBranchMutation = useSwitchBranch();
  const deleteMutation = useDeleteRepo();

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [pullError, setPullError] = useState<string[] | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string | null>(null);

  const handlePull = async () => {
    try {
      await pullMutation.mutateAsync({ repoId: repoId!, force: false });
      showToast("Repository updated", "success");
      setPullError(null);
    } catch (e: unknown) {
      const msg = typeof e === "string" ? e : e instanceof Error ? e.message : "Unknown error";
      if (msg.startsWith("DIRTY:")) {
        setPullError(msg.slice(6).split("\n").filter(Boolean));
      } else {
        showToast(`Pull failed: ${msg}`, "error");
      }
    }
  };

  const handleForcePull = async () => {
    try {
      await pullMutation.mutateAsync({ repoId: repoId!, force: true });
      showToast("Repository updated (local changes discarded)", "success");
      setPullError(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Pull failed: ${msg}`, "error");
    }
  };

  const handleBranchChange = async (branch: string) => {
    if (!repoId || branch === repo?.branch) return;
    try {
      await switchBranchMutation.mutateAsync({ repoId, branch });
      showToast(`Switched to branch '${branch}'`, "success");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Switch branch failed: ${msg}`, "error");
    }
  };

  const handleDelete = async () => {
    if (!repoId) return;
    try {
      await deleteMutation.mutateAsync(repoId);
      showToast("Repository deleted", "success");
      navigate("/resources/all");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Delete failed: ${msg}`, "error");
    }
  };

  if (isLoading) return <div className="text-gray-500 text-sm">Loading...</div>;
  if (!repo) return <div className="text-red-500 text-sm">Repository not found</div>;

  return (
    <div>
      <Header
        title={repo.name}
        actions={
          <div className="flex items-center gap-2">
            <button onClick={handlePull} disabled={pullMutation.isPending}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
              {pullMutation.isPending ? "Pulling..." : "Pull"}
            </button>
            <button onClick={() => window.open(repo.url, "_blank")}
              className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
              GitHub
            </button>
            <button onClick={() => setShowDeleteDialog(true)}
              className="px-3 py-1.5 text-sm text-red-600 border border-red-300 rounded-md hover:bg-red-50">
              Delete
            </button>
          </div>
        }
      />

      {/* Info card */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-6 space-y-2">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-gray-500">URL</span>
            <p className="font-mono text-xs truncate">{repo.url || "(unknown)"}</p>
          </div>
          <div>
            <span className="text-gray-500">Path</span>
            <p className="font-mono text-xs truncate">{repo.local_path}</p>
          </div>
          <div>
            <span className="text-gray-500">Branch</span>
            <div className="flex items-center gap-1 mt-0.5">
              {selectedBranch !== null ? (
                <select value={selectedBranch} onChange={() => setSelectedBranch(null)}
                  onBlur={() => { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { if (selectedBranch !== repo.branch) handleBranchChange(selectedBranch); setSelectedBranch(null); } if (e.key === "Escape") setSelectedBranch(null); }}
                  autoFocus className="text-xs border border-blue-300 rounded px-1 py-0.5 focus:outline-none">
                  {branches.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              ) : (
                <button onClick={() => setSelectedBranch(repo.branch)}
                  className="text-xs font-mono bg-gray-100 px-1.5 py-0.5 rounded hover:bg-gray-200">
                  {repo.branch} &#9660;
                </button>
              )}
            </div>
          </div>
          <div>
            <span className="text-gray-500">Status</span>
            <p className={`text-xs ${repo.has_changes ? "text-amber-600" : "text-green-600"}`}>
              {repo.has_changes ? "\u25CF Modified" : "\u25CF Clean"}
            </p>
          </div>
          <div className="col-span-2">
            <span className="text-gray-500">Resources</span>
            <div className="flex gap-3 mt-0.5 text-xs">
              {CATEGORIES.map((c) => {
                const count = countByCategory(repoResources, c.key);
                return count > 0 ? <span key={c.key} className={c.color}>{c.icon} {count} {c.label.toLowerCase()}</span> : null;
              })}
              {repoResources.length === 0 && <span className="text-gray-400">No resources found</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Resource sections */}
      <div>
        {CATEGORIES.filter((c) => countByCategory(repoResources, c.key) > 0).map((cat) => (
          <div key={cat.key} className="mt-4">
            <div className={`flex items-center gap-2 text-sm font-medium ${cat.color}`}>
              <span>{cat.icon}</span>
              <span>{cat.label}</span>
              <span className="text-xs text-gray-400">({countByCategory(repoResources, cat.key)})</span>
            </div>
            <div className="mt-2 space-y-2">
              {repoResources.filter((r) => r.category === cat.key).map((r) => (
                <ResourceCard key={r.id} resource={r} />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Dialogs */}
      {showDeleteDialog && (
        <RepoDeleteDialog repo={repo} onClose={() => setShowDeleteDialog(false)} onConfirm={handleDelete} />
      )}
      {pullError && (
        <RepoPullDialog files={pullError} onClose={() => setPullError(null)} onForcePull={handleForcePull} />
      )}
    </div>
  );
}
