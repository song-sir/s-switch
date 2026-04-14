import { useParams } from "react-router-dom";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import { ImportDialog } from "../components/resource/ImportDialog";
import { SkillAddDialog } from "../components/resource/SkillAddDialog";
import { useAppStore } from "../stores/appStore";
import { api } from "../lib/tauri";
import type { Category } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources", skill: "Skills", agent: "Agents", rule: "Rules", command: "Commands",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showSkillAdd, setShowSkillAdd] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  // Sort: global rules first, then alphabetical
  const sortedResources = useMemo(() => {
    const globalRuleSources = new Set(
      Object.values(settings?.platforms ?? {})
        .map((p) => p.global_rule?.source)
        .filter(Boolean) as string[],
    );
    return [...resources].sort((a, b) => {
      const aGlobal = a.category === "rule" && globalRuleSources.has(a.name);
      const bGlobal = b.category === "rule" && globalRuleSources.has(b.name);
      if (aGlobal && !bGlobal) return -1;
      if (!aGlobal && bGlobal) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [resources, settings]);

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
          <div className="flex gap-2">
            {(cat === "all" || cat === "skill") && (
              <button
                onClick={() => setShowSkillAdd(true)}
                className="px-3 py-1.5 text-sm border border-blue-600 text-blue-600 rounded-md hover:bg-blue-50"
              >
                + skills.sh
              </button>
            )}
            <button onClick={() => setShowImport(true)}
              className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">
              + Import
            </button>
          </div>
        }
      />
      <ResourceList resources={sortedResources} isLoading={isLoading} />
      {showImport && (
        <ImportDialog
          onClose={() => setShowImport(false)}
          onSuccess={handleImportSuccess}
          defaultCategory={cat !== "all" ? (cat as Category) : undefined}
        />
      )}
      {showSkillAdd && (
        <SkillAddDialog
          onClose={() => setShowSkillAdd(false)}
          onSuccess={async () => {
            setShowSkillAdd(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}
