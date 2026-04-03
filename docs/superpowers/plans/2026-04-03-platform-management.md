# Platform Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-platform management pages (Claude Code, OpenCode) with user-scope resource install/uninstall, accessible from a new "Agents" sidebar section.

**Architecture:** New `PlatformPage` component modeled after `ProjectPage`, with a read-only info card and category accordion. Sidebar gets a new "Agents" section listing platforms from config. Zustand store tracks accordion expand state per platform.

**Tech Stack:** React 18, TanStack Query, Zustand, Tailwind CSS v4, existing Tauri commands (no backend changes)

---

### Task 1: Add platform accordion expand state to Zustand store

**Files:**
- Modify: `src/stores/appStore.ts`

- [ ] **Step 1: Add `platformExpandedCategories` state and `togglePlatformCategory` action**

In `src/stores/appStore.ts`, add to the `AppState` interface and store implementation:

```typescript
// Add to AppState interface (after projectExpandedCategories):
  // Track which categories are expanded on platform pages (key: "platformId:category")
  platformExpandedCategories: Set<string>;
  togglePlatformCategory: (key: string) => void;
```

```typescript
// Add to create() initializer (after toggleProjectCategory):
  platformExpandedCategories: new Set(),
  togglePlatformCategory: (key) =>
    set((state) => {
      const next = new Set(state.platformExpandedCategories);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { platformExpandedCategories: next };
    }),
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/user/Downloads/workspace/usong/s-switch && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/stores/appStore.ts
git commit -m "feat: add platformExpandedCategories state to Zustand store"
```

---

### Task 2: Create PlatformPage component

**Files:**
- Create: `src/pages/PlatformPage.tsx`

- [ ] **Step 1: Create PlatformPage with info card and resource accordion**

Create `src/pages/PlatformPage.tsx` with the full implementation:

```tsx
import { useParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "../components/layout/Header";
import { PlatformIcon } from "../components/resource/PlatformIcon";
import { useAppStore } from "../stores/appStore";
import { useResources } from "../hooks/useResources";
import {
  usePlatforms,
  useInstallResource,
  useUninstallResource,
} from "../hooks/useInstallations";
import { api } from "../lib/tauri";
import type { Category, Resource, InstallStatus, PlatformStatus, PlatformConfig } from "../lib/types";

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

  // Filter categories to only those this platform supports
  const supportedCategories = CATEGORIES.filter(
    (cat) => platformConfig.mappings[cat.key] !== undefined,
  );

  return (
    <div>
      <Header title={platform.name} />
      <PlatformInfoCard
        platformId={platform.id}
        platformName={platform.name}
        configDir={platformConfig.user_config_dir}
        mappings={platformConfig.mappings}
      />
      <div className="mt-6">
        <PlatformAccordion
          platformId={platform.id}
          platform={platform}
          categories={supportedCategories}
        />
      </div>
    </div>
  );
}

// --- Platform Info Card ---

function PlatformInfoCard({
  platformId,
  platformName,
  configDir,
  mappings,
}: {
  platformId: string;
  platformName: string;
  configDir: string;
  mappings: Record<string, unknown>;
}) {
  const categoryLabels: Record<string, { label: string; badgeClass: string }> = {
    skill: { label: "Skills", badgeClass: "bg-purple-100 text-purple-700" },
    agent: { label: "Agents", badgeClass: "bg-blue-100 text-blue-700" },
    rule: { label: "Rules", badgeClass: "bg-green-100 text-green-700" },
    command: { label: "Commands", badgeClass: "bg-orange-100 text-orange-700" },
  };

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
          {Object.keys(mappings).map((key) => {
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
}: {
  platformId: string;
  platform: PlatformStatus;
  categories: { key: Category; label: string; color: string }[];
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
}: {
  category: Category;
  label: string;
  color: string;
  expanded: boolean;
  onToggle: () => void;
  platformId: string;
  platform: PlatformStatus;
  hasBorderTop: boolean;
}) {
  const { data: resources = [] } = useResources(category);

  // Query install status for all resources (only when expanded)
  const allResources = flattenResources(resources);
  const installStatusMap = useAllInstallStatuses(allResources, category, expanded);

  // Sort: installed first, then alphabetical
  const sortedResources = sortResources(resources, installStatusMap, platformId);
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
}: {
  resource: Resource;
  platformId: string;
  platform: PlatformStatus;
  installStatusMap: Record<string, InstallStatus[]>;
  onToggleInstall: (resource: Resource) => void;
  isToggling: boolean;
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

      {/* Children list for directory rules */}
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
  enabled: boolean,
): Record<string, InstallStatus[]> {
  const queryResult = useQuery({
    queryKey: ["install-status-batch", "platform", category, resources.map((r) => r.rel_path).join(",")],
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
): Resource[] {
  return [...resources].sort((a, b) => {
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
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/user/Downloads/workspace/usong/s-switch && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/pages/PlatformPage.tsx
git commit -m "feat: create PlatformPage with info card and resource accordion"
```

---

### Task 3: Add route for PlatformPage

**Files:**
- Modify: `src/App.tsx`

- [ ] **Step 1: Import PlatformPage and add route**

In `src/App.tsx`, add the import at the top (after the ProjectPage import):

```typescript
import { PlatformPage } from "./pages/PlatformPage";
```

Add the route inside `<Routes>` (after the ProjectPage route):

```tsx
<Route path="/platforms/:platformId" element={<PlatformPage />} />
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/user/Downloads/workspace/usong/s-switch && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/App.tsx
git commit -m "feat: add /platforms/:platformId route"
```

---

### Task 4: Add "Agents" section to Sidebar

**Files:**
- Modify: `src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Import usePlatforms and useLocation, add Agents section**

Replace the entire `src/components/layout/Sidebar.tsx` content. The changes are:
1. Import `usePlatforms` from `useInstallations` hook
2. Import `useLocation` from react-router-dom to detect active platform route
3. Add "Agents" section between Resources and Projects in the nav

Add imports at the top:

```typescript
import { useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import type { Category } from "../../lib/types";
import { useProjects } from "../../hooks/useProjects";
import { usePlatforms } from "../../hooks/useInstallations";
import { ProjectAddDialog } from "../project/ProjectAddDialog";
```

Inside the `Sidebar` function, add after existing hooks:

```typescript
const location = useLocation();
const { data: platforms = [] } = usePlatforms();
```

Add the "Agents" section in the nav JSX, between the categories map and the Projects section (after the closing of `{categories.map(...)}`):

```tsx
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1 mt-4">Agents</div>
        {platforms.map((p) => (
          <button key={p.id} onClick={() => navigate(`/platforms/${p.id}`)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
              location.pathname === `/platforms/${p.id}` ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
            }`}>
            <span className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold text-white"
              style={{ backgroundColor: p.id === "claude_code" ? "#f97316" : p.id === "opencode" ? "#8b5cf6" : "#6b7280" }}>
              {p.id === "claude_code" ? "CC" : p.id === "opencode" ? "OC" : p.id.slice(0, 2).toUpperCase()}
            </span>
            {p.name}
          </button>
        ))}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd /Users/user/Downloads/workspace/usong/s-switch && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/layout/Sidebar.tsx
git commit -m "feat: add Agents section to sidebar with platform list"
```

---

### Task 5: Manual verification in Tauri dev

- [ ] **Step 1: Start dev server**

Run: `cd /Users/user/Downloads/workspace/usong/s-switch && npm run tauri dev`

- [ ] **Step 2: Verify sidebar**

Check that:
- "AGENTS" section appears between Resources and Projects
- Claude Code and OpenCode are listed with colored icons
- Clicking a platform navigates to `/platforms/claude_code` or `/platforms/opencode`
- Active platform is highlighted in blue

- [ ] **Step 3: Verify PlatformPage info card**

Check that:
- Platform name and icon display correctly
- Config directory shows (e.g., `~/.claude`)
- Supported resources badges show correct types (Claude Code: 4 types, OpenCode: 3 types without Rules)

- [ ] **Step 4: Verify resource accordion**

Check that:
- Only supported categories show for each platform
- Expanding a category loads and displays resources
- Install counts are accurate ("N installed / M total")
- Already-installed resources appear first in the list
- Platform icon button shows colored when installed, gray when not

- [ ] **Step 5: Verify install/uninstall**

Check that:
- Clicking a gray icon installs the resource (creates symlink in `~/.claude/skills/` etc.)
- Icon turns colored after install
- Clicking a colored icon uninstalls (removes symlink)
- Icon turns gray after uninstall
- Verify symlinks on disk: `ls -la ~/.claude/skills/` or similar

- [ ] **Step 6: Verify "Platform Not Found"**

Navigate to `/platforms/nonexistent` — should show "Platform Not Found" message.
