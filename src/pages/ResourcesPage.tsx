import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import { InstallDialog } from "../components/install/InstallDialog";
import { ImportDialog } from "../components/resource/ImportDialog";
import type { Category, Resource } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources", skill: "Skills", agent: "Agents", rule: "Rules", command: "Commands",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [installTarget, setInstallTarget] = useState<Resource | null>(null);
  const [showImport, setShowImport] = useState(false);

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

  const handleImportSuccess = async () => {
    setShowImport(false);
    await refresh();
  };

  return (
    <div>
      <Header
        title={categoryTitles[cat] || "Resources"}
        onRefresh={handleRefresh}
        isRefreshing={isRefreshing}
        actions={
          <button onClick={() => setShowImport(true)}
            className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">
            + Import
          </button>
        }
      />
      <ResourceList resources={resources} isLoading={isLoading} onInstall={handleInstall} />
      {installTarget && (
        <InstallDialog
          resource={installTarget}
          onClose={() => setInstallTarget(null)}
          onSuccess={handleInstallSuccess}
        />
      )}
      {showImport && (
        <ImportDialog
          onClose={() => setShowImport(false)}
          onSuccess={handleImportSuccess}
        />
      )}
    </div>
  );
}
