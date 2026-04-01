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
import { PlatformIcon } from "../components/resource/PlatformIcon";
import type { Category, InstallStatus } from "../lib/types";

function parseFrontmatter(content: string): Record<string, string> | null {
  if (!content.startsWith("---")) return null;
  const rest = content.slice(3);
  const endIndex = rest.indexOf("---");
  if (endIndex === -1) return null;
  const block = rest.slice(0, endIndex);
  const result: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;
    const key = trimmed.slice(0, colonIndex).trim();
    let value = trimmed.slice(colonIndex + 1).trim();
    value = value.replace(/^["']|["']$/g, "");
    if (key) result[key] = value;
  }
  return Object.keys(result).length > 0 ? result : null;
}

const categoryColors: Record<string, string> = {
  skill: "bg-purple-100 text-purple-700",
  agent: "bg-blue-100 text-blue-700",
  rule: "bg-green-100 text-green-700",
  command: "bg-orange-100 text-orange-700",
};

export function ResourceDetailPage() {
  const { category, name } = useParams<{ category: string; name: string }>();
  const navigate = useNavigate();

  const { data: resources = [] } = useQuery({
    queryKey: ["resources", category],
    queryFn: () => api.scanCategory(category!),
    enabled: !!category,
  });
  // Search top-level resources and their children (for directory rule sub-files)
  const resource = resources.find((r) => r.name === name)
    ?? resources.flatMap((r) => r.children ?? []).find((c) => c.name === name);

  const { data: content } = useQuery({
    queryKey: ["preview", resource?.rel_path],
    queryFn: () => api.previewResource(resource!.rel_path),
    enabled: !!resource,
  });
  const frontmatter = content ? parseFrontmatter(content) : null;

  const { data: platforms = [] } = usePlatforms();
  const { data: projects = [] } = useProjects();

  // Filesystem-based install status detection
  const projectRefs = projects.map((p) => ({ id: p.id, path: p.path }));
  const { data: installStatuses = [] } = useResourceInstallStatus(
    resource?.name ?? "",
    resource?.rel_path ?? "",
    resource?.category ?? "",
    projectRefs,
  );

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const supportedPlatforms = platforms.filter((p) => {
    const config = settings?.platforms[p.id];
    return config?.mappings[category as Category] !== undefined;
  });

  // Find install status from filesystem check results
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
        // Uninstall: delete the symlink
        await uninstallMutation.mutateAsync({ symlinkPath: status.symlink_path });
      } else {
        // Install: create symlink
        await installMutation.mutateAsync({
          resourceName: resource.name,
          resourceRelPath: resource.rel_path,
          resourceIsDir: resource.is_dir,
          category: resource.category,
          platformId,
          scope,
          projectPath: scope === "project" ? projectPath : undefined,
          projectId: scope === "project" ? projectId : undefined,
        });
      }
    } catch (err) {
      console.error("Toggle failed:", err);
    }
  };

  const isToggling = installMutation.isPending || uninstallMutation.isPending;

  if (!resource) {
    return (
      <div className="p-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700 mb-4">← 返回</button>
        <p className="text-gray-500">Resource not found.</p>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => navigate(-1)} className="text-gray-500 hover:text-gray-700 text-sm">← 返回</button>
        <h1 className="text-xl font-bold">{resource.name}</h1>
        <span className={`text-xs px-2 py-0.5 rounded ${categoryColors[resource.category] || "bg-gray-100"}`}>
          {resource.category}
        </span>
      </div>

      {/* Frontmatter */}
      {frontmatter && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 mb-6">
          <div className="text-xs font-semibold text-gray-400 uppercase mb-2">Frontmatter</div>
          <div className="space-y-1 font-mono text-sm">
            {Object.entries(frontmatter).map(([key, value]) => (
              <div key={key}>
                <span className="text-amber-600">{key}:</span>{" "}
                <span className="text-gray-700">{value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Install Management */}
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        {/* User level row */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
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

        {/* Project section */}
        {projects.length > 0 && (
          <>
            <div className="px-4 py-2 text-xs font-semibold text-gray-400 uppercase bg-gray-50 border-b border-gray-100">
              项目级别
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
    </div>
  );
}
