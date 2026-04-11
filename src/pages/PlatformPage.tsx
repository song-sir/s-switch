import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "../components/layout/Header";
import { PlatformIcon } from "../components/resource/PlatformIcon";
import { ConfigPanel } from "../components/config/ConfigPanel";
import { useAppStore } from "../stores/appStore";
import { useResources } from "../hooks/useResources";
import {
  usePlatforms,
  useInstallResource,
  useUninstallResource,
} from "../hooks/useInstallations";
import { api } from "../lib/tauri";
import type { Category, Resource, InstallStatus, PlatformStatus } from "../lib/types";

const CATEGORIES: { key: Category; label: string; color: string }[] = [
  { key: "skill", label: "Skills", color: "text-purple-600" },
  { key: "agent", label: "Agents", color: "text-blue-600" },
  { key: "rule", label: "Rules", color: "text-green-600" },
  { key: "command", label: "Commands", color: "text-orange-600" },
];

export function PlatformPage() {
  const { platformId } = useParams<{ platformId: string }>();
  const { data: platforms = [] } = usePlatforms();
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });
  const activeTab = useAppStore((s) => s.platformActiveTab[platformId || ""] || "resources");
  const setActiveTab = useAppStore((s) => s.setPlatformActiveTab);

  const platform = platforms.find((p) => p.id === platformId);
  const platformConfig = platformId ? settings?.platforms[platformId] : undefined;

  if (!platform || !platformConfig) {
    return (
      <div>
        <Header title="Platform Not Found" />
        <p className="text-gray-500">The platform could not be found.</p>
      </div>
    );
  }

  const supportedCategories = CATEGORIES.filter(
    (cat) =>
      platformConfig.mappings[cat.key] !== undefined ||
      (cat.key === "rule" && platformConfig.global_rule != null),
  );

  return (
    <div>
      <Header title={platform.name} />
      <PlatformInfoCard
        platformId={platform.id}
        platformName={platform.name}
        configDir={platformConfig.user_config_dir}
        mappings={platformConfig.mappings}
        hasGlobalRule={platformConfig.global_rule != null}
      />

      {/* Tab bar */}
      <div className="flex border-b-2 border-gray-200 mt-6 mb-4">
        <button
          onClick={() => setActiveTab(platform.id, "resources")}
          className={`px-4 py-2 text-sm font-medium -mb-[2px] ${
            activeTab === "resources"
              ? "border-b-2 border-blue-500 text-blue-600"
              : "text-gray-400 hover:text-gray-600"
          }`}
        >
          Resources
        </button>
        <button
          onClick={() => setActiveTab(platform.id, "config")}
          className={`px-4 py-2 text-sm font-medium -mb-[2px] ${
            activeTab === "config"
              ? "border-b-2 border-blue-500 text-blue-600"
              : "text-gray-400 hover:text-gray-600"
          }`}
        >
          Config
        </button>
      </div>

      {/* Tab content */}
      {activeTab === "resources" ? (
        <PlatformAccordion
          platformId={platform.id}
          platform={platform}
          categories={supportedCategories}
          platformConfig={platformConfig}
        />
      ) : (
        <ConfigPanel platformId={platform.id} />
      )}
    </div>
  );
}

// --- Platform Info Card ---

function PlatformInfoCard({
  platformId,
  platformName,
  configDir,
  mappings,
  hasGlobalRule,
}: {
  platformId: string;
  platformName: string;
  configDir: string;
  mappings: Record<string, { dir: string; link_type: string }>;
  hasGlobalRule: boolean;
}) {
  const categoryLabels: Record<string, { label: string; badgeClass: string }> = {
    skill: { label: "Skills", badgeClass: "bg-purple-100 text-purple-700" },
    agent: { label: "Agents", badgeClass: "bg-blue-100 text-blue-700" },
    rule: { label: "Rules", badgeClass: "bg-green-100 text-green-700" },
    command: { label: "Commands", badgeClass: "bg-orange-100 text-orange-700" },
  };

  const badgeKeys = new Set(Object.keys(mappings));
  if (hasGlobalRule) badgeKeys.add("rule");

  return (
    <div className="max-w-lg border border-gray-200 rounded-md p-4 bg-white">
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Platform</span>
        <div className="flex items-center gap-2 mt-0.5">
          <PlatformIcon
            platformId={platformId}
            platformName={platformName}
            active={true}
            onClick={() => {}}
            loading={false}
          />
          <span className="text-sm font-medium">{platformName}</span>
        </div>
      </div>
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Config Directory</span>
        <p className="text-sm text-gray-600 font-mono">{configDir}</p>
      </div>
      <div>
        <span className="text-xs font-semibold text-gray-400 uppercase">Supported Resources</span>
        <div className="flex gap-1.5 mt-1">
          {Array.from(badgeKeys).map((key) => {
            const info = categoryLabels[key];
            if (!info) return null;
            return (
              <span key={key} className={`text-xs px-2 py-0.5 rounded-full font-medium ${info.badgeClass}`}>
                {info.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// --- Platform Accordion ---

function PlatformAccordion({
  platformId,
  platform,
  categories,
  platformConfig,
}: {
  platformId: string;
  platform: PlatformStatus;
  categories: { key: Category; label: string; color: string }[];
  platformConfig: import("../lib/types").PlatformConfig;
}) {
  const expandedCategories = useAppStore((s) => s.platformExpandedCategories);
  const toggleCategory = useAppStore((s) => s.togglePlatformCategory);

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      {categories.map((cat, i) => (
        <CategorySection
          key={cat.key}
          category={cat.key}
          label={cat.label}
          color={cat.color}
          expanded={expandedCategories.has(`${platformId}:${cat.key}`)}
          onToggle={() => toggleCategory(`${platformId}:${cat.key}`)}
          platformId={platformId}
          platform={platform}
          hasBorderTop={i > 0}
          globalRuleSource={
            cat.key === "rule" ? platformConfig.global_rule?.source : undefined
          }
          globalRuleOnly={
            !platformConfig.mappings[cat.key] && cat.key === "rule"
          }
        />
      ))}
    </div>
  );
}

// --- Category Section ---

function CategorySection({
  category,
  label,
  color,
  expanded,
  onToggle,
  platformId,
  platform,
  hasBorderTop,
  globalRuleSource,
  globalRuleOnly,
}: {
  category: Category;
  label: string;
  color: string;
  expanded: boolean;
  onToggle: () => void;
  platformId: string;
  platform: PlatformStatus;
  hasBorderTop: boolean;
  globalRuleSource?: string;
  globalRuleOnly?: boolean;
}) {
  const { data: rawResources = [] } = useResources(category);

  // When platform only supports global rule (not full category), filter to that resource
  const resources = globalRuleOnly && globalRuleSource
    ? rawResources.filter((r) => r.name === globalRuleSource)
    : rawResources;

  const allResources = flattenResources(resources);
  const installStatusMap = useAllInstallStatuses(allResources, category, platformId, expanded);

  const sortedResources = sortResources(resources, installStatusMap, platformId, globalRuleSource);
  const installedCount = countInstalled(resources, installStatusMap, platformId);

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();
  const isToggling = installMutation.isPending || uninstallMutation.isPending;

  const handleToggleInstall = async (resource: Resource) => {
    const statuses = installStatusMap[resource.rel_path] ?? [];
    const status = statuses.find(
      (s) => s.platform === platformId && s.scope === "user",
    );
    try {
      if (status?.installed) {
        await uninstallMutation.mutateAsync({ symlinkPath: status.symlink_path });
      } else {
        await installMutation.mutateAsync({
          resourceName: resource.name,
          resourceRelPath: resource.rel_path,
          resourceIsDir: resource.is_dir,
          category: resource.category,
          platformId,
          scope: "user",
        });
      }
    } catch (err) {
      console.error("Toggle install failed:", err);
    }
  };

  return (
    <div className={hasBorderTop ? "border-t border-gray-200" : ""}>
      <div
        className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-gray-50"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2">
          <span className="text-gray-400 text-xs">{expanded ? "▼" : "▶"}</span>
          <span className={`font-semibold text-sm ${color}`}>{label}</span>
        </div>
        <span className="text-xs text-gray-400">
          {installedCount} installed / {resources.length} total
        </span>
      </div>
      {expanded && (
        <div className="px-3 pb-3 space-y-1.5">
          {sortedResources.length === 0 ? (
            <p className="text-sm text-gray-400 py-2 px-1">No resources in this category.</p>
          ) : (
            sortedResources.map((resource) => (
              <PlatformResourceCard
                key={resource.id}
                resource={resource}
                platformId={platformId}
                platform={platform}
                installStatusMap={installStatusMap}
                onToggleInstall={handleToggleInstall}
                isToggling={isToggling}
                globalRuleSource={globalRuleSource}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

// --- Platform Resource Card ---

const descriptionStyle: React.CSSProperties = {
  fontSize: "0.75rem",
  lineHeight: "1rem",
  color: "#6b7280",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  width: "100%",
};

const categoryColors: Record<string, string> = {
  skill: "bg-purple-100 text-purple-700",
  agent: "bg-blue-100 text-blue-700",
  rule: "bg-green-100 text-green-700",
  command: "bg-orange-100 text-orange-700",
};

function PlatformResourceCard({
  resource,
  platformId,
  platform,
  installStatusMap,
  onToggleInstall,
  isToggling,
  globalRuleSource,
}: {
  resource: Resource;
  platformId: string;
  platform: PlatformStatus;
  installStatusMap: Record<string, InstallStatus[]>;
  onToggleInstall: (resource: Resource) => void;
  isToggling: boolean;
  globalRuleSource?: string;
}) {
  const navigate = useNavigate();
  const expanded = useAppStore((s) => s.expandedResources.has(resource.name));
  const toggleExpanded = useAppStore((s) => s.toggleExpanded);
  const hasChildren = resource.children && resource.children.length > 0;

  const handleCardClick = () => {
    navigate(`/resources/detail/${resource.category}/${encodeURIComponent(resource.name)}`);
  };

  const statuses = installStatusMap[resource.rel_path] ?? [];
  const isInstalled = statuses.some(
    (s) => s.platform === platformId && s.scope === "user" && s.installed,
  );

  return (
    <div className="border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow overflow-hidden">
      <div className="flex items-center gap-3 p-3">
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
            {globalRuleSource && resource.name === globalRuleSource && (
              <span className="text-xs px-1.5 py-0.5 rounded whitespace-nowrap bg-amber-100 text-amber-700">Global</span>
            )}
            {hasChildren && (
              <span className="text-xs text-gray-400">{resource.children!.length} files</span>
            )}
          </div>
          {resource.description && (
            <p style={descriptionStyle} title={resource.description}>{resource.description}</p>
          )}
        </div>

        <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
          <PlatformIcon
            platformId={platformId}
            platformName={platform.name}
            active={isInstalled}
            loading={isToggling}
            onClick={() => onToggleInstall(resource)}
          />
        </div>
      </div>

      {expanded && hasChildren && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          {resource.children!.map((child, i) => {
            const childStatuses = installStatusMap[child.rel_path] ?? [];
            const childInstalled = childStatuses.some(
              (s) => s.platform === platformId && s.scope === "user" && s.installed,
            );
            return (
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
                <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                  <PlatformIcon
                    platformId={platformId}
                    platformName={platform.name}
                    active={childInstalled}
                    loading={isToggling}
                    onClick={() => onToggleInstall(child)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --- Helper functions ---

function flattenResources(resources: Resource[]): Resource[] {
  const result: Resource[] = [];
  for (const r of resources) {
    result.push(r);
    if (r.children) {
      result.push(...r.children);
    }
  }
  return result;
}

function useAllInstallStatuses(
  resources: Resource[],
  category: string,
  platformId: string,
  enabled: boolean,
): Record<string, InstallStatus[]> {
  const queryResult = useQuery({
    queryKey: ["install-status-batch", "platform", platformId, category, resources.map((r) => r.rel_path).join(",")],
    queryFn: async () => {
      const results: Record<string, InstallStatus[]> = {};
      await Promise.all(
        resources.map(async (r) => {
          const statuses = await api.checkResourceInstalled(r.name, r.rel_path, r.category, []);
          results[r.rel_path] = statuses;
        }),
      );
      return results;
    },
    enabled: enabled && resources.length > 0,
  });

  return queryResult.data ?? {};
}

function isResourceInstalled(
  resource: Resource,
  statusMap: Record<string, InstallStatus[]>,
  platformId: string,
): boolean {
  const statuses = statusMap[resource.rel_path] ?? [];
  return statuses.some(
    (s) => s.platform === platformId && s.scope === "user" && s.installed,
  );
}

function sortResources(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  platformId: string,
  globalRuleSource?: string,
): Resource[] {
  return [...resources].sort((a, b) => {
    // Global rule always first
    const aGlobal = globalRuleSource != null && a.name === globalRuleSource;
    const bGlobal = globalRuleSource != null && b.name === globalRuleSource;
    if (aGlobal && !bGlobal) return -1;
    if (!aGlobal && bGlobal) return 1;
    const aInstalled = isResourceInstalled(a, statusMap, platformId);
    const bInstalled = isResourceInstalled(b, statusMap, platformId);
    if (aInstalled && !bInstalled) return -1;
    if (!aInstalled && bInstalled) return 1;
    return a.name.localeCompare(b.name);
  });
}

function countInstalled(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  platformId: string,
): number {
  return resources.filter((r) => isResourceInstalled(r, statusMap, platformId)).length;
}
