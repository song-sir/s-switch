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

export function ResourceCard({ resource, onInstall }: ResourceCardProps) {
  return (
    <div className="border border-gray-200 rounded-lg p-4 bg-white hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1 mr-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="font-medium text-sm">{resource.name}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded shrink-0 ${categoryColors[resource.category] || "bg-gray-100"}`}>
              {resource.category}
            </span>
          </div>
          {resource.description && (
            <p
              className="text-xs text-gray-500 overflow-hidden text-ellipsis whitespace-nowrap max-w-full"
              style={{ display: "block" }}
              title={resource.description}
            >
              {resource.description}
            </p>
          )}
          <p className="text-xs text-gray-400">{resource.rel_path}</p>
        </div>
        <button onClick={() => onInstall(resource)}
          className="px-3 py-1 text-xs bg-blue-600 text-white rounded-md hover:bg-blue-700">
          Install
        </button>
      </div>
    </div>
  );
}
