import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "../../stores/appStore";
import { api } from "../../lib/tauri";
import type { Resource } from "../../lib/types";

interface ResourceCardProps {
  resource: Resource;
  onDelete?: (resource: Resource) => void;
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

export function ResourceCard({ resource, onDelete }: ResourceCardProps) {
  const navigate = useNavigate();
  const expanded = useAppStore((s) => s.expandedResources.has(resource.name));
  const toggleExpanded = useAppStore((s) => s.toggleExpanded);
  const hasChildren = resource.children && resource.children.length > 0;
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const isGlobal = resource.category === "rule" && settings
    && Object.values(settings.platforms).some((p) => p.global_rule?.source === resource.name);

  const handleClick = () => {
    navigate(`/resources/detail/${resource.category}/${encodeURIComponent(resource.name)}`);
  };

  return (
    <div className="border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow overflow-hidden">
      {/* Main row */}
      <div
        className="flex items-start justify-between gap-3 p-4 cursor-pointer hover:bg-gray-50"
        onClick={handleClick}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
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
            <span
              className={`text-xs px-1.5 py-0.5 rounded whitespace-nowrap ${categoryColors[resource.category] || "bg-gray-100"}`}
            >
              {resource.category}
            </span>
            {isGlobal && (
              <span className="text-xs px-1.5 py-0.5 rounded whitespace-nowrap bg-amber-100 text-amber-700">Global</span>
            )}
            {resource.repo_id && !isGlobal && (
              <span className="text-xs px-1.5 py-0.5 rounded whitespace-nowrap bg-gray-100 text-gray-500">[{resource.repo_id}]</span>
            )}
            {hasChildren && (
              <span className="text-xs text-gray-400">
                {resource.children!.length} files
              </span>
            )}
          </div>
          {resource.description && (
            <p style={descriptionStyle} title={resource.description}>
              {resource.description}
            </p>
          )}
        </div>
        {!resource.repo_id && onDelete && (
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(resource); }}
            className="text-gray-300 hover:text-red-500 transition-colors shrink-0 p-1"
            title="Delete"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
          </button>
        )}
      </div>

      {/* Children list for directory rules */}
      {expanded && hasChildren && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          {resource.children!.map((child, i) => (
            <div
              key={child.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer hover:bg-gray-100 ${
                i > 0 ? "border-t border-gray-100" : ""
              }`}
              onClick={() => navigate(`/resources/detail/${child.category}/${encodeURIComponent(child.name)}`)}
            >
              <div style={{ minWidth: 0, flex: 1 }} className="pl-6">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">📄</span>
                  <span className="text-sm text-gray-700">{child.name}</span>
                </div>
                {child.description && (
                  <p
                    style={descriptionStyle}
                    className="pl-6"
                    title={child.description}
                  >
                    {child.description}
                  </p>
                )}
              </div>
              {!resource.repo_id && onDelete && (
                <button
                  onClick={(e) => { e.stopPropagation(); onDelete(child); }}
                  className="text-gray-300 hover:text-red-500 transition-colors shrink-0 p-1"
                  title="Delete"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
