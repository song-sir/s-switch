import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "../components/layout/Header";
import { ProjectResourceCard } from "../components/project/ProjectResourceCard";
import { ProjectDeleteDialog } from "../components/project/ProjectDeleteDialog";
import { useProjects, useUpdateProjectDescription, useDeleteProject } from "../hooks/useProjects";
import { useResources } from "../hooks/useResources";
import {
  usePlatforms,
  useInstallResource,
  useUninstallResource,
} from "../hooks/useInstallations";
import { useAppStore } from "../stores/appStore";
import { api } from "../lib/tauri";
import type { Category, Resource, InstallStatus, PlatformStatus } from "../lib/types";

const CATEGORIES: { key: Category; label: string; color: string }[] = [
  { key: "skill", label: "Skills", color: "text-purple-600" },
  { key: "agent", label: "Agents", color: "text-blue-600" },
  { key: "rule", label: "Rules", color: "text-green-600" },
  { key: "command", label: "Commands", color: "text-orange-600" },
];

export function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: projects = [] } = useProjects();
  const project = projects.find((p) => p.id === id);
  const deleteMutation = useDeleteProject();
  const showToast = useAppStore((s) => s.showToast);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  if (!project) {
    return (
      <div>
        <Header title="Project Not Found" />
        <p className="text-gray-500">The project could not be found.</p>
      </div>
    );
  }

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync({ id: project.id, path: project.path });
      showToast("Project removed", "success");
      navigate("/resources/all");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Remove failed: ${msg}`, "error");
    }
  };

  return (
    <div>
      <Header
        title={project.name}
        actions={
          <button onClick={() => setShowDeleteDialog(true)}
            className="px-3 py-1.5 text-sm text-red-600 border border-red-300 rounded-md hover:bg-red-50">
            Delete
          </button>
        }
      />
      <ProjectInfoCard
        projectId={project.id}
        name={project.name}
        path={project.path}
        description={project.description}
        createdAt={project.created_at}
      />
      <div className="mt-6">
        <ResourceAccordion projectId={project.id} projectPath={project.path} />
      </div>
      {showDeleteDialog && (
        <ProjectDeleteDialog
          project={project}
          onClose={() => setShowDeleteDialog(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

// --- Project Info Card ---

function ProjectInfoCard({
  projectId,
  name,
  path,
  description,
  createdAt,
}: {
  projectId: string;
  name: string;
  path: string;
  description?: string;
  createdAt: string | null;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(description ?? "");
  const updateDescription = useUpdateProjectDescription();

  const handleSave = async () => {
    await updateDescription.mutateAsync({ id: projectId, description: editValue.trim() });
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValue(description ?? "");
    setIsEditing(false);
  };

  return (
    <div className="max-w-lg border border-gray-200 rounded-md p-4 bg-white">
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Name</span>
        <p className="text-sm">{name}</p>
      </div>
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Path</span>
        <p className="text-sm text-gray-600">{path}</p>
      </div>
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Description</span>
        {isEditing ? (
          <div className="mt-1">
            <textarea
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              rows={2}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm resize-none"
              autoFocus
            />
            <div className="flex gap-2 mt-1">
              <button
                onClick={handleSave}
                disabled={updateDescription.isPending}
                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {updateDescription.isPending ? "Saving..." : "Save"}
              </button>
              <button
                onClick={handleCancel}
                className="px-3 py-1 text-xs border border-gray-300 rounded hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 mt-0.5">
            <p className="text-sm text-gray-600 flex-1">
              {description || <span className="text-gray-400">No description</span>}
            </p>
            <button
              onClick={() => { setEditValue(description ?? ""); setIsEditing(true); }}
              className="text-gray-400 hover:text-gray-600 text-sm shrink-0"
              title="Edit description"
            >
              ✏️
            </button>
          </div>
        )}
      </div>
      {createdAt && (
        <div>
          <span className="text-xs font-semibold text-gray-400 uppercase">Registered</span>
          <p className="text-sm text-gray-600">{createdAt}</p>
        </div>
      )}
    </div>
  );
}

// --- Resource Accordion ---

function ResourceAccordion({ projectId, projectPath }: { projectId: string; projectPath: string }) {
  const expandedCategories = useAppStore((s) => s.projectExpandedCategories);
  const toggleCategory = useAppStore((s) => s.toggleProjectCategory);

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      {CATEGORIES.map((cat, i) => (
        <CategorySection
          key={cat.key}
          category={cat.key}
          label={cat.label}
          color={cat.color}
          expanded={expandedCategories.has(cat.key)}
          onToggle={() => toggleCategory(cat.key)}
          projectId={projectId}
          projectPath={projectPath}
          hasBorderTop={i > 0}
        />
      ))}
    </div>
  );
}

// --- Category Section ---

function CategorySection({
  category,
  label,
  color,
  expanded,
  onToggle,
  projectId,
  projectPath,
  hasBorderTop,
}: {
  category: Category;
  label: string;
  color: string;
  expanded: boolean;
  onToggle: () => void;
  projectId: string;
  projectPath: string;
  hasBorderTop: boolean;
}) {
  const { data: rawResources = [] } = useResources(category);
  const { data: platforms = [] } = usePlatforms();
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  // Global rules are user-scope only — exclude from project page
  const globalRuleSources = new Set(
    Object.values(settings?.platforms ?? {})
      .map((p) => p.global_rule?.source)
      .filter(Boolean) as string[],
  );
  const resources = category === "rule"
    ? rawResources.filter((r) => !globalRuleSources.has(r.name))
    : rawResources;

  const supportedPlatforms = platforms.filter((p) => {
    const config = settings?.platforms[p.id];
    return config?.mappings[category] !== undefined;
  });

  // Query install status for all resources in this category (only when expanded)
  const projectRef = [{ id: projectId, path: projectPath }];
  const allResources = flattenResources(resources);
  const installStatusQueries = useAllInstallStatuses(allResources, category, projectRef, expanded);

  // Sort: installed first, then alphabetical
  const sortedResources = sortResources(resources, installStatusQueries, projectId, supportedPlatforms);

  const installedCount = countInstalled(resources, installStatusQueries, projectId, supportedPlatforms);

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();
  const isToggling = installMutation.isPending || uninstallMutation.isPending;

  const handleToggleInstall = async (platformId: string, resource: Resource) => {
    const statuses = installStatusQueries[resource.rel_path] ?? [];
    const status = statuses.find(
      (s) => s.platform === platformId && s.scope === "project" && s.project_id === projectId,
    );
    try {
      if (status?.installed) {
        await uninstallMutation.mutateAsync({ symlinkPath: status.symlink_path });
      } else {
        await installMutation.mutateAsync({
          resourceName: resource.name,
          resourceRelPath: resource.rel_path,
          resourceIsDir: resource.is_dir,
          category: resource.category,
          platformId,
          scope: "project",
          projectPath,
          projectId,
        });
      }
    } catch (err) {
      console.error("Toggle install failed:", err);
    }
  };

  return (
    <div className={hasBorderTop ? "border-t border-gray-200" : ""}>
      <div
        className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-50"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2">
          <span className="text-gray-400 text-xs">{expanded ? "▼" : "▶"}</span>
          <span className={`font-semibold text-sm ${color}`}>{label}</span>
        </div>
        <span className="text-xs text-gray-400">
          {installedCount} installed / {resources.length} total
        </span>
      </div>
      {expanded && (
        <div className="px-3 pb-3 space-y-1.5">
          {sortedResources.length === 0 ? (
            <p className="text-sm text-gray-400 py-2 px-1">No resources in this category.</p>
          ) : (
            sortedResources.map((resource) => (
              <ProjectResourceCard
                key={resource.id}
                resource={resource}
                projectId={projectId}
                projectPath={projectPath}
                installStatusMap={installStatusQueries}
                supportedPlatforms={supportedPlatforms}
                onToggleInstall={handleToggleInstall}
                isToggling={isToggling}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

// --- Helper functions ---

/** Flatten resources + their children into a single list for install status queries */
function flattenResources(resources: Resource[]): Resource[] {
  const result: Resource[] = [];
  for (const r of resources) {
    result.push(r);
    if (r.children) {
      result.push(...r.children);
    }
  }
  return result;
}

/** Hook: query install status for each resource, returns a map of rel_path → InstallStatus[] */
function useAllInstallStatuses(
  resources: Resource[],
  category: string,
  projectRef: { id: string; path: string }[],
  enabled: boolean,
): Record<string, InstallStatus[]> {
  const queryResult = useQuery({
    queryKey: ["install-status-batch", category, projectRef[0]?.id, resources.map((r) => r.rel_path).join(",")],
    queryFn: async () => {
      const results: Record<string, InstallStatus[]> = {};
      await Promise.all(
        resources.map(async (r) => {
          const statuses = await api.checkResourceInstalled(r.name, r.rel_path, r.category, projectRef);
          results[r.rel_path] = statuses;
        }),
      );
      return results;
    },
    enabled: enabled && resources.length > 0,
  });

  return queryResult.data ?? {};
}

/** Check if a resource is installed on any supported platform for this project */
function isResourceInstalled(
  resource: Resource,
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): boolean {
  const statuses = statusMap[resource.rel_path] ?? [];
  return platforms.some((p) => {
    const s = statuses.find(
      (st) => st.platform === p.id && st.scope === "project" && st.project_id === projectId,
    );
    return s?.installed ?? false;
  });
}

/** Sort resources: installed first, then alphabetical within each group */
function sortResources(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): Resource[] {
  return [...resources].sort((a, b) => {
    const aInstalled = isResourceInstalled(a, statusMap, projectId, platforms);
    const bInstalled = isResourceInstalled(b, statusMap, projectId, platforms);
    if (aInstalled && !bInstalled) return -1;
    if (!aInstalled && bInstalled) return 1;
    return a.name.localeCompare(b.name);
  });
}

/** Count how many top-level resources are installed on any platform */
function countInstalled(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): number {
  return resources.filter((r) => isResourceInstalled(r, statusMap, projectId, platforms)).length;
}
