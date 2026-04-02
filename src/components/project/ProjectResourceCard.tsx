import { useNavigate } from "react-router-dom";
import { useAppStore } from "../../stores/appStore";
import { PlatformIcon } from "../resource/PlatformIcon";
import type { Resource, InstallStatus, PlatformStatus } from "../../lib/types";

interface ProjectResourceCardProps {
  resource: Resource;
  projectId: string;
  projectPath: string;
  installStatusMap: Record<string, InstallStatus[]>;
  supportedPlatforms: PlatformStatus[];
  onToggleInstall: (platformId: string, resource: Resource) => void;
  isToggling: boolean;
}

const categoryColors: Record<string, string> = {
  skill: "bg-purple-100 text-purple-700",
  agent: "bg-blue-100 text-blue-700",
  rule: "bg-green-100 text-green-700",
  command: "bg-orange-100 text-orange-700",
};

const descriptionStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  lineHeight: "1rem",
  color: "#6b7280",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  width: "100%",
};

function findStatus(
  statuses: InstallStatus[],
  platformId: string,
  projectId: string,
): InstallStatus | undefined {
  return statuses.find(
    (s) => s.platform === platformId && s.scope === "project" && s.project_id === projectId,
  );
}

export function ProjectResourceCard({
  resource,
  projectId,
  projectPath,
  installStatusMap,
  supportedPlatforms,
  onToggleInstall,
  isToggling,
}: ProjectResourceCardProps) {
  void projectPath; // used by parent for install command, not directly in this component
  const navigate = useNavigate();
  const expanded = useAppStore((s) => s.expandedResources.has(resource.name));
  const toggleExpanded = useAppStore((s) => s.toggleExpanded);
  const hasChildren = resource.children && resource.children.length > 0;

  const handleCardClick = () => {
    navigate(`/resources/detail/${resource.category}/${encodeURIComponent(resource.name)}`);
  };

  return (
    <div className="border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow overflow-hidden">
      {/* Main row */}
      <div className="flex items-center gap-3 p-3">
        {/* Left side: clickable to navigate */}
        <div
          className="flex-1 min-w-0 cursor-pointer hover:bg-gray-50 rounded -m-1 p-1"
          onClick={handleCardClick}
        >
          <div className="flex items-center gap-2 mb-0.5">
            {hasChildren && (
              <button
                onClick={(e) => { e.stopPropagation(); toggleExpanded(resource.name); }}
                className="text-gray-400 hover:text-gray-600 text-xs w-4 shrink-0"
              >
                {expanded ? "▼" : "▶"}
              </button>
            )}
            <span className="font-medium text-sm">{resource.name}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded whitespace-nowrap ${categoryColors[resource.category] || "bg-gray-100"}`}>
              {resource.category}
            </span>
            {hasChildren && (
              <span className="text-xs text-gray-400">{resource.children!.length} files</span>
            )}
          </div>
          {resource.description && (
            <p style={descriptionStyle} title={resource.description}>{resource.description}</p>
          )}
        </div>

        {/* Right side: platform icons */}
        <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          {supportedPlatforms.map((p) => {
            const status = findStatus(installStatusMap[resource.rel_path] ?? [], p.id, projectId);
            return (
              <PlatformIcon
                key={p.id}
                platformId={p.id}
                platformName={p.name}
                active={status?.installed ?? false}
                loading={isToggling}
                onClick={() => onToggleInstall(p.id, resource)}
              />
            );
          })}
        </div>
      </div>

      {/* Children list for directory rules */}
      {expanded && hasChildren && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          {resource.children!.map((child, i) => (
            <div
              key={child.id}
              className={`flex items-center gap-3 px-3 py-2.5 ${i > 0 ? "border-t border-gray-100" : ""}`}
            >
              <div
                className="flex-1 min-w-0 pl-6 cursor-pointer hover:bg-gray-100 rounded -m-1 p-1"
                onClick={() => navigate(`/resources/detail/${child.category}/${encodeURIComponent(child.name)}`)}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">📄</span>
                  <span className="text-sm text-gray-700">{child.name}</span>
                </div>
                {child.description && (
                  <p style={descriptionStyle} className="pl-6" title={child.description}>{child.description}</p>
                )}
              </div>
              <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {supportedPlatforms.map((p) => {
                  const childStatus = findStatus(installStatusMap[child.rel_path] ?? [], p.id, projectId);
                  return (
                    <PlatformIcon
                      key={p.id}
                      platformId={p.id}
                      platformName={p.name}
                      active={childStatus?.installed ?? false}
                      loading={isToggling}
                      onClick={() => onToggleInstall(p.id, child)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
