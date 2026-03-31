import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import { InstallDialog } from "../components/install/InstallDialog";
import type { Category, Resource } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources", skill: "Skills", agent: "Agents", rule: "Rules", common: "Common",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [installTarget, setInstallTarget] = useState<Resource | null>(null);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  const handleInstall = (resource: Resource) => {
    setInstallTarget(resource);
  };

  const handleInstallSuccess = async () => {
    setInstallTarget(null);
    await refresh();
  };

  return (
    <div>
      <Header title={categoryTitles[cat] || "Resources"} onRefresh={handleRefresh} isRefreshing={isRefreshing} />
      <ResourceList resources={resources} isLoading={isLoading} onInstall={handleInstall} />
      {installTarget && (
        <InstallDialog
          resource={installTarget}
          onClose={() => setInstallTarget(null)}
          onSuccess={handleInstallSuccess}
        />
      )}
    </div>
  );
}
