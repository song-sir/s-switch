import { useState } from "react";
import type { Resource } from "../../lib/types";

interface ResourceCardProps {
  resource: Resource;
  onInstall: (resource: Resource) => void;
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

export function ResourceCard({ resource, onInstall }: ResourceCardProps) {
  const [expanded, setExpanded] = useState(false);
  const hasChildren = resource.children && resource.children.length > 0;

  return (
    <div className="border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow overflow-hidden">
      {/* Main row */}
      <div className="flex items-start justify-between gap-3 p-4">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="flex items-center gap-2 mb-0.5">
            {hasChildren && (
              <button
                onClick={() => setExpanded(!expanded)}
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
          <p className="text-xs text-gray-400 mt-0.5">{resource.rel_path}</p>
        </div>
        <button
          onClick={() => onInstall(resource)}
          className="px-3 py-1 text-xs bg-blue-600 text-white rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          Install
        </button>
      </div>

      {/* Children list for directory rules */}
      {expanded && hasChildren && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          {resource.children!.map((child, i) => (
            <div
              key={child.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                i > 0 ? "border-t border-gray-100" : ""
              }`}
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
              <button
                onClick={() => onInstall(child)}
                className="px-2.5 py-0.5 text-xs border border-gray-300 text-gray-600 rounded hover:bg-gray-100 whitespace-nowrap shrink-0"
              >
                Install
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
