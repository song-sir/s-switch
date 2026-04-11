import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Header } from "../components/layout/Header";
import { PlatformIcon } from "../components/resource/PlatformIcon";
import { RepoDeleteDialog } from "../components/repo/RepoDeleteDialog";
import { RepoPullDialog } from "../components/repo/RepoPullDialog";
import {
  useGetRepo, usePullRepo, useSwitchBranch, useDeleteRepo,
  useGetRepoBranches,
} from "../hooks/useRepos";
import { useResources } from "../hooks/useResources";
import {
  usePlatforms, useInstallResource, useUninstallResource, useResourceInstallStatus,
} from "../hooks/useInstallations";
import { useProjects } from "../hooks/useProjects";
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

function RepoCategorySection({ repoId, category, resources, platforms, projects }: {
  repoId: string;
  category: { key: Category; label: string; color: string; icon: string };
  resources: Resource[];
  platforms: { id: string; name: string }[];
  projects: { id: string; path: string }[];
}) {
  const expanded = useAppStore((s) => s.repoExpandedCategories.has(`${repoId}:${category.key}`));
  const toggleRepoCategory = useAppStore((s) => s.toggleRepoCategory);
  const expandKey = `${repoId}:${category.key}`;
  return (
    <div className="mt-4 border border-gray-200 rounded-lg overflow-hidden">
      <button
        onClick={() => toggleRepoCategory(expandKey)}
        className={`w-full flex items-center justify-between px-4 py-3 text-sm font-medium ${category.color} hover:bg-gray-50`}
      >
        <div className="flex items-center gap-2">
          <span>{expanded ? "\u25BC" : "\u25B6"}</span>
          <span>{category.icon}</span>
          <span>{category.label}</span>
          <span className="text-xs text-gray-400">({resources.length})</span>
        </div>
      </button>
      {expanded && (
        <div className="border-t border-gray-100 bg-white">
          {resources.map((r) => (
            <RepoResourceCard key={r.id} resource={r} platforms={platforms} projects={projects} />
          ))}
        </div>
      )}
    </div>
  );
}

function RepoResourceCard({ resource, platforms, projects }: {
  resource: Resource; platforms: { id: string; name: string }[]; projects: { id: string; path: string }[];
}) {
  const navigate = useNavigate();
  const projectRefs = projects.map((p) => ({ id: p.id, path: p.path }));
  const { data: statuses = [] } = useResourceInstallStatus(
    resource.name, resource.rel_path, resource.category, projectRefs
  );

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();
  const showToast = useAppStore((s) => s.showToast);

  const handleInstall = async (platformId: string) => {
    try {
      await installMutation.mutateAsync({
        resourceName: resource.name,
        resourceRelPath: resource.rel_path,
        resourceIsDir: resource.is_dir,
        category: resource.category,
        platformId,
        scope: "user",
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : String(e);
      showToast(msg, "error");
    }
  };

  const handleUninstall = async (symlinkPath: string) => {
    try {
      await uninstallMutation.mutateAsync({ symlinkPath });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : String(e);
      showToast(msg, "error");
    }
  };

  const isInstalled = (platformId: string) =>
    statuses.some((s) => s.platform === platformId && s.scope === "user" && s.installed);

  return (
    <div
      className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-gray-50 border-t border-gray-100 cursor-pointer"
      onClick={() => navigate(`/resources/detail/${resource.category}/${encodeURIComponent(resource.name)}`)}
    >
      <div className="min-w-0 flex-1">
        <span className="text-sm">{resource.name}</span>
        {resource.description && (
          <p className="text-xs text-gray-400 truncate">{resource.description}</p>
        )}
      </div>
      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
        {platforms.map((p) => {
          const installed = isInstalled(p.id);
          const userStatus = statuses.find((s) => s.platform === p.id && s.scope === "user");
          return (
            <PlatformIcon
              key={p.id}
              platformId={p.id}
              platformName={p.name}
              active={installed}
              onClick={() => installed && userStatus ? handleUninstall(userStatus.symlink_path) : handleInstall(p.id)}
            />
          );
        })}
      </div>
    </div>
  );
}

export function RepoPage() {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);

  const { data: repo, isLoading } = useGetRepo(repoId ?? "");
  const { data: branches = [] } = useGetRepoBranches(repoId ?? "");
  const { data: resources = [] } = useResources("all");
  const repoResources = resources.filter((r) => r.repo_id === repoId);

  const { data: platforms = [] } = usePlatforms();
  const { data: projects = [] } = useProjects();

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
            <button onClick={() => openUrl(repo.url)}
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
        <div className="flex items-center gap-2 mb-2">
          <h2 className="text-lg font-semibold">{repo.name}</h2>
          <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-600">Git Repo</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-gray-500">URL</span>
            <p className="font-mono text-xs truncate" title={repo.url}>{repo.url || "(unknown)"}</p>
          </div>
          <div className="col-span-2">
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
              {repo.has_changes ? `\u25CF ${repo.changed_files.length} modified files` : "\u25CF Clean"}
            </p>
          </div>
          <div>
            <span className="text-gray-500">Last Sync</span>
            <p className="text-xs">{repo.last_sync ? new Date(repo.last_sync).toLocaleString() : "Never"}</p>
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
          <RepoCategorySection
            key={cat.key}
            repoId={repoId!}
            category={cat}
            resources={repoResources.filter((r) => r.category === cat.key)}
            platforms={platforms}
            projects={projects}
          />
        ))}
      </div>

      {/* Dialogs */}
      {showDeleteDialog && (
        <RepoDeleteDialog repo={repo} onClose={() => setShowDeleteDialog(false)} onConfirm={handleDelete} />
      )}
      {pullError && (
        <RepoPullDialog repoName={repo.name} files={pullError} onClose={() => setPullError(null)} onForcePull={handleForcePull} />
      )}
    </div>
  );
}
