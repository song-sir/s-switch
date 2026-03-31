import { useParams } from "react-router-dom";
import { useState } from "react";
import { useResources } from "../hooks/useResources";
import { Header } from "../components/layout/Header";
import { ResourceList } from "../components/resource/ResourceList";
import type { Category, Resource } from "../lib/types";

const categoryTitles: Record<string, string> = {
  all: "All Resources", skill: "Skills", agent: "Agents", rule: "Rules", common: "Common",
};

export function ResourcesPage() {
  const { category = "all" } = useParams<{ category: string }>();
  const cat = category as Category | "all";
  const { data: resources = [], isLoading, refresh } = useResources(cat);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  const handleInstall = (_resource: Resource) => {
    console.log("Install:", _resource);
  };

  return (
    <div>
      <Header title={categoryTitles[cat] || "Resources"} onRefresh={handleRefresh} isRefreshing={isRefreshing} />
      <ResourceList resources={resources} isLoading={isLoading} onInstall={handleInstall} />
    </div>
  );
}
