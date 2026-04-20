import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/tauri";
import { useProjects } from "../hooks/useProjects";
import {
  usePlatforms,
  useResourceInstallStatus,
  useInstallResource,
  useUninstallResource,
} from "../hooks/useInstallations";
import { useDeleteResource } from "../hooks/useResources";
import { ResourceDeleteDialog } from "../components/resource/ResourceDeleteDialog";
import { PlatformIcon } from "../components/resource/PlatformIcon";
import { useAppStore } from "../stores/appStore";
import type { Category, InstallStatus } from "../lib/types";

const categoryColors: Record<string, string> = {
  skill: "bg-purple-100 text-purple-700",
  agent: "bg-blue-100 text-blue-700",
  rule: "bg-green-100 text-green-700",
  command: "bg-orange-100 text-orange-700",
};

export function ResourceDetailPage() {
  const { category, name } = useParams<{ category: string; name: string }>();
  const navigate = useNavigate();
  const showToast = useAppStore((s) => s.showToast);

  const { data: resources = [] } = useQuery({
    queryKey: ["resources", category],
    queryFn: () => api.scanCategory(category!),
    enabled: !!category,
  });
  const resource = resources.find((r) => r.name === name)
    ?? resources.flatMap((r) => r.children ?? []).find((c) => c.name === name);

  const { data: content } = useQuery({
    queryKey: ["preview", resource?.rel_path],
    queryFn: () => api.previewResource(resource!.rel_path, resource!.repo_id ?? undefined),
    enabled: !!resource,
  });

  const [editContent, setEditContent] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [isSavingContent, setIsSavingContent] = useState(false);

  // Sync content when loaded
  useEffect(() => {
    if (content !== undefined) {
      setEditContent(content);
      setIsDirty(false);
    }
  }, [content]);

  const { data: platforms = [] } = usePlatforms();
  const { data: projects = [] } = useProjects();

  const projectRefs = projects.map((p) => ({ id: p.id, path: p.path }));
  const { data: installStatuses = [] } = useResourceInstallStatus(
    resource?.name ?? "",
    resource?.rel_path ?? "",
    resource?.category ?? "",
    projectRefs,
    resource?.repo_id ?? undefined,
  );

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const supportedPlatforms = platforms.filter((p) => {
    const config = settings?.platforms[p.id];
    if (!config) return false;
    // Global rule: platform supports it via global_rule mapping even without rule in mappings
    if (resource && config.global_rule?.source === resource.name && resource.category === "rule") {
      return true;
    }
    return config.mappings[category as Category] !== undefined;
  });

  const findStatus = (platformId: string, scope: "user" | "project", projectId?: string): InstallStatus | undefined => {
    return installStatuses.find(
      (s) =>
        s.platform === platformId &&
        s.scope === scope &&
        (scope === "user" ? true : s.project_id === projectId),
    );
  };

  const handleToggle = async (platformId: string, scope: "user" | "project", projectId?: string, projectPath?: string) => {
    if (!resource) return;
    const status = findStatus(platformId, scope, projectId);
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
          scope,
          projectPath: scope === "project" ? projectPath : undefined,
          projectId: scope === "project" ? projectId : undefined,
          repoName: resource.repo_id ?? undefined,
        });
      }
    } catch (err) {
      console.error("Toggle failed:", err);
    }
  };

  const isToggling = installMutation.isPending || uninstallMutation.isPending;

  const deleteMutation = useDeleteResource();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Check if this is a global rule (user-scope only, no project-level install)
  const isGlobalRule = resource?.category === "rule" && settings
    && Object.values(settings.platforms).some((p) => p.global_rule?.source === resource?.name);

  // Directory rules don't have editable content
  const isDirectoryRule = resource?.category === "rule" && resource?.is_dir;
  const showContent = !!resource && !isDirectoryRule;

  const handleSaveContent = async () => {
    if (!resource) return;
    setIsSavingContent(true);
    try {
      // For skills, the rel_path points to the skill directory.
      // preview_resource reads SKILL.md inside it, so save should target SKILL.md too.
      const savePath = resource.category === "skill"
        ? resource.rel_path + "/SKILL.md"
        : resource.rel_path;
      await api.saveResourceContent(savePath, editContent, resource.repo_id ?? undefined);
      setIsDirty(false);
      showToast("Content saved", "success");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Save failed: ${msg}`, "error");
    } finally {
      setIsSavingContent(false);
    }
  };

  const handleDelete = async () => {
    if (!resource) return;
    try {
      await deleteMutation.mutateAsync({
        relPath: resource.rel_path,
        category: resource.category,
        name: resource.name,
        projectPaths: projectRefs,
      });
      showToast(`${resource.name} deleted`, "success");
      navigate(-1);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Delete failed: ${msg}`, "error");
    }
  };

  if (!resource) {
    return (
      <div className="p-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700 mb-4">{"\u2190"} Back</button>
        <p className="text-gray-500">Resource not found.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700 text-sm">{"\u2190"} Back</button>
        <h1 className="text-xl font-bold">{resource.name}</h1>
        <span className={`text-xs px-2 py-0.5 rounded ${categoryColors[resource.category] || "bg-gray-100"}`}>
          {resource.category}
        </span>
        {isGlobalRule && (
          <span className="text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-700">Global</span>
        )}
        {resource.repo_id && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">[{resource.repo_id}]</span>
        )}
        {!resource.repo_id && (
          <button
            onClick={() => setShowDeleteDialog(true)}
            className="ml-auto text-sm text-red-500 hover:text-red-700 border border-red-300 rounded-md px-2 py-0.5 hover:bg-red-50"
          >
            Delete
          </button>
        )}
      </div>

      {/* Install Management */}
      <div className="border border-gray-200 rounded-lg overflow-hidden mb-6">
        <div className={`flex items-center gap-3 px-4 py-3${!isGlobalRule && projects.length > 0 ? " border-b border-gray-100" : ""}`}>
          {supportedPlatforms.map((p) => (
            <PlatformIcon
              key={p.id}
              platformId={p.id}
              platformName={p.name}
              active={findStatus(p.id, "user")?.installed ?? false}
              loading={isToggling}
              onClick={() => handleToggle(p.id, "user")}
            />
          ))}
        </div>

        {!isGlobalRule && projects.length > 0 && (
          <>
            <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase bg-gray-50 border-b border-gray-100">
              Projects
            </div>
            {projects.map((project) => (
              <div key={project.id} className="flex items-center px-4 py-3 border-b border-gray-100 last:border-b-0">
                <span className="flex-1 text-sm text-gray-700">{project.name}</span>
                <div className="flex gap-3">
                  {supportedPlatforms.map((p) => (
                    <PlatformIcon
                      key={p.id}
                      platformId={p.id}
                      platformName={p.name}
                      active={findStatus(p.id, "project", project.id)?.installed ?? false}
                      loading={isToggling}
                      onClick={() => handleToggle(p.id, "project", project.id, project.path)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {/* Resource Content (editable) */}
      {showContent && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold text-gray-700">
              {resource.category === "skill" ? "SKILL.md" : resource.name}
            </div>
            <div className="flex items-center gap-2">
              {isDirty && <span className="text-xs text-amber-500">Unsaved changes</span>}
              <button
                onClick={handleSaveContent}
                disabled={!isDirty || isSavingContent}
                className="px-4 py-1.5 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSavingContent ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
          <textarea
            value={editContent}
            onChange={(e) => { setEditContent(e.target.value); setIsDirty(true); }}
            spellCheck={false}
            className="w-full min-h-[400px] p-4 text-sm font-mono bg-gray-900 text-gray-200 rounded-lg border-2 border-transparent focus:border-blue-500 focus:outline-none resize-y"
          />
        </div>
      )}
      {showDeleteDialog && resource && (
        <ResourceDeleteDialog
          resourceName={resource.name}
          category={resource.category}
          onClose={() => setShowDeleteDialog(false)}
          onConfirm={() => { setShowDeleteDialog(false); handleDelete(); }}
        />
      )}
    </div>
  );
}
