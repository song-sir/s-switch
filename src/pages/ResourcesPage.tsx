import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import { ImportDialog } from "../components/resource/ImportDialog";
import { useAppStore } from "../stores/appStore";
import type { Category } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources", skill: "Skills", agent: "Agents", rule: "Rules", command: "Commands",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refresh();
      showToast("Resources refreshed", "success");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Refresh failed: ${msg}`, "error");
    } finally {
      setIsRefreshing(false);
    }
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
      <ResourceList resources={resources} isLoading={isLoading} />
      {showImport && (
        <ImportDialog
          onClose={() => setShowImport(false)}
          onSuccess={handleImportSuccess}
          defaultCategory={cat !== "all" ? (cat as Category) : undefined}
        />
      )}
    </div>
  );
}
