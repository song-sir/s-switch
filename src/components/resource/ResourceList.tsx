import type { Resource } from "../../lib/types";
import { ResourceCard } from "./ResourceCard";

interface ResourceListProps {
  resources: Resource[];
  isLoading: boolean;
  onInstall: (resource: Resource) => void;
}

export function ResourceList({ resources, isLoading, onInstall }: ResourceListProps) {
  if (isLoading) {
    return <div className="flex items-center justify-center py-12 text-gray-500">Loading resources...</div>;
  }
  if (resources.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <p>No resources found.</p>
        <p className="text-sm mt-1">Add resources to your repository or import from external sources.</p>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      {resources.map((resource) => (
        <ResourceCard key={resource.id} resource={resource} onInstall={onInstall} />
      ))}
    </div>
  );
}
