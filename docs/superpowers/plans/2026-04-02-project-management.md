# Project Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add project description field and full resource management (install/uninstall per platform) to the project detail page.

**Architecture:** Extend the existing data layer (SQLite migration v3 + Rust model/command changes + frontend DB/types/hooks) to support project description. Build a new ProjectResourceCard component for the project page that reuses PlatformIcon for install/uninstall. The project page gets a full rewrite with info card + four-category accordion.

**Tech Stack:** Tauri 2.x (Rust), React 18, TypeScript, TailwindCSS v4, Zustand, TanStack Query, @tauri-apps/plugin-sql

---

### Task 1: SQLite Migration v3 — Add description column

**Files:**
- Modify: `src-tauri/src/db.rs`

- [ ] **Step 1: Add migration v3 to db.rs**

Add a third migration entry to the `get_migrations()` vector:

```rust
        Migration {
            version: 3,
            description: "add_description_to_projects",
            sql: "ALTER TABLE projects ADD COLUMN description TEXT;",
            kind: MigrationKind::Up,
        },
```

Insert this after the existing version 2 migration (after line 61, before the closing `]`).

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: `Finished` with no errors

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/db.rs
git commit -m "feat: add SQLite migration v3 for project description column"
```

---

### Task 2: Rust model + command — Add description to Project

**Files:**
- Modify: `src-tauri/src/models.rs`
- Modify: `src-tauri/src/commands.rs`

- [ ] **Step 1: Add description field to Project struct**

In `src-tauri/src/models.rs`, add `description` to the `Project` struct after the `path` field:

```rust
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub path: String,
    pub description: Option<String>,
    pub pinned: bool,
    pub created_at: Option<String>,
}
```

- [ ] **Step 2: Update register_project command**

In `src-tauri/src/commands.rs`, modify the `register_project` function to accept and pass through `description`:

```rust
#[tauri::command]
pub fn register_project(name: String, path: String, description: Option<String>) -> Result<Project, String> {
    let full_path = platform::expand_tilde(&path);
    if !full_path.exists() {
        return Err(format!("Project path does not exist: {}", path));
    }
    Ok(Project {
        id: Uuid::new_v4().to_string(),
        name,
        path: full_path.to_string_lossy().to_string(),
        description,
        pinned: false,
        created_at: Some(chrono::Utc::now().to_rfc3339()),
    })
}
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: `Finished` with no errors

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/models.rs src-tauri/src/commands.rs
git commit -m "feat: add description field to Project model and register_project command"
```

---

### Task 3: Frontend data layer — types, db, tauri API, hooks

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/db.ts`
- Modify: `src/lib/tauri.ts`
- Modify: `src/hooks/useProjects.ts`

- [ ] **Step 1: Add description to Project type**

In `src/lib/types.ts`, add `description` to the `Project` interface after `path`:

```typescript
export interface Project {
  id: string;
  name: string;
  path: string;
  description?: string;
  pinned: boolean;
  created_at: string | null;
}
```

- [ ] **Step 2: Update ProjectRow and DB functions**

In `src/lib/db.ts`, update `ProjectRow` to include description:

```typescript
export interface ProjectRow {
  id: string;
  name: string;
  path: string;
  description: string | null;
  pinned: number; // SQLite boolean
  created_at: string;
}
```

Update `dbInsertProject` to accept and write description:

```typescript
export async function dbInsertProject(id: string, name: string, path: string, description?: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO projects (id, name, path, description) VALUES ($1, $2, $3, $4)",
    [id, name, path, description ?? null],
  );
}
```

Add `dbUpdateProjectDescription`:

```typescript
export async function dbUpdateProjectDescription(id: string, description: string): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE projects SET description = $1 WHERE id = $2", [description, id]);
}
```

- [ ] **Step 3: Update tauri API registerProject**

In `src/lib/tauri.ts`, update the `registerProject` function to accept description:

```typescript
  registerProject: (name: string, path: string, description?: string) =>
    invoke<Project>("register_project", { name, path, description: description ?? null }),
```

- [ ] **Step 4: Update useProjects hook — map description + add update mutation**

In `src/hooks/useProjects.ts`, update the `useProjects` query to map description, update `useRegisterProject` to accept description, and add `useUpdateProjectDescription`:

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { dbListProjects, dbInsertProject, dbDeleteProject, dbUpdateProjectDescription } from "../lib/db";
import { api } from "../lib/tauri";
import type { Project } from "../lib/types";

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: async (): Promise<Project[]> => {
      const rows = await dbListProjects();
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        path: r.path,
        description: r.description ?? undefined,
        pinned: r.pinned === 1,
        created_at: r.created_at,
      }));
    },
  });
}

export function useRegisterProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, path, description }: { name: string; path: string; description?: string }) => {
      const project = await api.registerProject(name, path, description);
      await dbInsertProject(project.id, project.name, project.path, description);
      return project;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateProjectDescription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, description }: { id: string; description: string }) => {
      await dbUpdateProjectDescription(id, description);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await dbDeleteProject(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
```

- [ ] **Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors (or only pre-existing ones)

- [ ] **Step 6: Commit**

```bash
git add src/lib/types.ts src/lib/db.ts src/lib/tauri.ts src/hooks/useProjects.ts
git commit -m "feat: add description to frontend data layer (types, db, tauri API, hooks)"
```

---

### Task 4: ProjectAddDialog — Add description textarea

**Files:**
- Modify: `src/components/project/ProjectAddDialog.tsx`

- [ ] **Step 1: Add description state and textarea**

Replace the full `ProjectAddDialog` component:

```typescript
import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { useRegisterProject } from "../../hooks/useProjects";

interface ProjectAddDialogProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function ProjectAddDialog({ onClose, onSuccess }: ProjectAddDialogProps) {
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const registerProject = useRegisterProject();

  const handleBrowse = async () => {
    const selected = await open({ directory: true, multiple: false });
    if (selected) {
      setPath(selected as string);
      if (!name) {
        const parts = (selected as string).split("/");
        setName(parts[parts.length - 1] || "");
      }
    }
  };

  const handleAdd = async () => {
    if (!name || !path) return;
    setError(null);
    try {
      await registerProject.mutateAsync({
        name,
        path,
        description: description.trim() || undefined,
      });
      onSuccess();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Failed to add project";
      setError(msg);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold mb-4">Add Project</h3>

        <label className="block text-sm font-medium text-gray-700 mb-1">Project Name</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)}
          placeholder="my-project" className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4" />

        <label className="block text-sm font-medium text-gray-700 mb-1">Project Path</label>
        <div className="flex gap-2 mb-4">
          <input type="text" value={path} onChange={(e) => setPath(e.target.value)}
            placeholder="/Users/you/workspace/my-project"
            className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm" />
          <button onClick={handleBrowse} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Browse</button>
        </div>

        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional project description"
          rows={2}
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm mb-4 resize-none" />

        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700">{error}</div>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">Cancel</button>
          <button onClick={handleAdd} disabled={registerProject.isPending || !name || !path}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50">
            {registerProject.isPending ? "Adding..." : "Add Project"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/project/ProjectAddDialog.tsx
git commit -m "feat: add description textarea to ProjectAddDialog"
```

---

### Task 5: Zustand store — Add projectExpandedCategories

**Files:**
- Modify: `src/stores/appStore.ts`

- [ ] **Step 1: Add projectExpandedCategories state**

Replace the full store file:

```typescript
import { create } from "zustand";
import type { Category } from "../lib/types";

interface AppState {
  selectedPlatform: string;
  setSelectedPlatform: (platform: string) => void;
  selectedCategory: Category | "all";
  setSelectedCategory: (category: Category | "all") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  // Track which directory resources are expanded (by resource name)
  expandedResources: Set<string>;
  toggleExpanded: (name: string) => void;
  // Track which categories are expanded on project page
  projectExpandedCategories: Set<string>;
  toggleProjectCategory: (category: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  selectedPlatform: "claude_code",
  setSelectedPlatform: (platform) => set({ selectedPlatform: platform }),
  selectedCategory: "all",
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  sidebarCollapsed: false,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  expandedResources: new Set(),
  toggleExpanded: (name) =>
    set((state) => {
      const next = new Set(state.expandedResources);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return { expandedResources: next };
    }),
  projectExpandedCategories: new Set(),
  toggleProjectCategory: (category) =>
    set((state) => {
      const next = new Set(state.projectExpandedCategories);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return { projectExpandedCategories: next };
    }),
}));
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/stores/appStore.ts
git commit -m "feat: add projectExpandedCategories to Zustand store"
```

---

### Task 6: ProjectResourceCard component

**Files:**
- Create: `src/components/project/ProjectResourceCard.tsx`

- [ ] **Step 1: Create ProjectResourceCard component**

```typescript
import { useNavigate } from "react-router-dom";
import { useAppStore } from "../../stores/appStore";
import { PlatformIcon } from "../resource/PlatformIcon";
import type { Resource, InstallStatus, PlatformStatus } from "../../lib/types";

interface ProjectResourceCardProps {
  resource: Resource;
  projectId: string;
  projectPath: string;
  installStatusMap: Record<string, InstallStatus[]>;
  supportedPlatforms: PlatformStatus[];
  onToggleInstall: (platformId: string, resource: Resource) => void;
  isToggling: boolean;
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

function findStatus(
  statuses: InstallStatus[],
  platformId: string,
  projectId: string,
): InstallStatus | undefined {
  return statuses.find(
    (s) => s.platform === platformId && s.scope === "project" && s.project_id === projectId,
  );
}

export function ProjectResourceCard({
  resource,
  projectId,
  projectPath,
  installStatusMap,
  supportedPlatforms,
  onToggleInstall,
  isToggling,
}: ProjectResourceCardProps) {
  const navigate = useNavigate();
  const expanded = useAppStore((s) => s.expandedResources.has(resource.name));
  const toggleExpanded = useAppStore((s) => s.toggleExpanded);
  const hasChildren = resource.children && resource.children.length > 0;

  const handleCardClick = () => {
    navigate(`/resources/detail/${resource.category}/${encodeURIComponent(resource.name)}`);
  };

  return (
    <div className="border border-gray-200 rounded-lg bg-white hover:shadow-sm transition-shadow overflow-hidden">
      {/* Main row */}
      <div className="flex items-center gap-3 p-3">
        {/* Left side: clickable to navigate */}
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

        {/* Right side: platform icons */}
        <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
          {supportedPlatforms.map((p) => {
            const status = findStatus(installStatusMap[resource.rel_path] ?? [], p.id, projectId);
            return (
              <PlatformIcon
                key={p.id}
                platformId={p.id}
                platformName={p.name}
                active={status?.installed ?? false}
                loading={isToggling}
                onClick={() => onToggleInstall(p.id, resource)}
              />
            );
          })}
        </div>
      </div>

      {/* Children list for directory rules */}
      {expanded && hasChildren && (
        <div className="border-t border-gray-100 bg-gray-50/50">
          {resource.children!.map((child, i) => (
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
              <div className="flex gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {supportedPlatforms.map((p) => {
                  const childStatus = findStatus(installStatusMap[child.rel_path] ?? [], p.id, projectId);
                  return (
                    <PlatformIcon
                      key={p.id}
                      platformId={p.id}
                      platformName={p.name}
                      active={childStatus?.installed ?? false}
                      loading={isToggling}
                      onClick={() => onToggleInstall(p.id, child)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Note on install statuses:** The component receives `installStatusMap` — a `Record<string, InstallStatus[]>` keyed by resource `rel_path`. This includes entries for both parent resources and their children. The parent page (Task 7) builds this map by querying install status for all flattened resources (parent + children) in one batch query.

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/components/project/ProjectResourceCard.tsx
git commit -m "feat: create ProjectResourceCard component with platform icon install controls"
```

---

### Task 7: ProjectPage rewrite — Info card + resource accordion

**Files:**
- Modify: `src/pages/ProjectPage.tsx`

This is the largest task. The page has two major sections: (1) project info card with editable description, (2) four-category accordion with resource cards.

- [ ] **Step 1: Write the complete ProjectPage**

```typescript
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Header } from "../components/layout/Header";
import { ProjectResourceCard } from "../components/project/ProjectResourceCard";
import { useProjects, useUpdateProjectDescription } from "../hooks/useProjects";
import { useResources } from "../hooks/useResources";
import {
  usePlatforms,
  useResourceInstallStatus,
  useInstallResource,
  useUninstallResource,
} from "../hooks/useInstallations";
import { useAppStore } from "../stores/appStore";
import { api } from "../lib/tauri";
import type { Category, Resource, InstallStatus, PlatformStatus } from "../lib/types";

const CATEGORIES: { key: Category; label: string; color: string }[] = [
  { key: "skill", label: "Skills", color: "text-purple-600" },
  { key: "agent", label: "Agents", color: "text-blue-600" },
  { key: "rule", label: "Rules", color: "text-green-600" },
  { key: "command", label: "Commands", color: "text-orange-600" },
];

export function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { data: projects = [] } = useProjects();
  const project = projects.find((p) => p.id === id);

  if (!project) {
    return (
      <div>
        <Header title="Project Not Found" />
        <p className="text-gray-500">The project could not be found.</p>
      </div>
    );
  }

  return (
    <div>
      <Header title={project.name} />
      <ProjectInfoCard
        projectId={project.id}
        name={project.name}
        path={project.path}
        description={project.description}
        createdAt={project.created_at}
      />
      <div className="mt-6">
        <ResourceAccordion projectId={project.id} projectPath={project.path} />
      </div>
    </div>
  );
}

// --- Project Info Card ---

function ProjectInfoCard({
  projectId,
  name,
  path,
  description,
  createdAt,
}: {
  projectId: string;
  name: string;
  path: string;
  description?: string;
  createdAt: string | null;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(description ?? "");
  const updateDescription = useUpdateProjectDescription();

  const handleSave = async () => {
    await updateDescription.mutateAsync({ id: projectId, description: editValue.trim() });
    setIsEditing(false);
  };

  const handleCancel = () => {
    setEditValue(description ?? "");
    setIsEditing(false);
  };

  return (
    <div className="max-w-lg border border-gray-200 rounded-md p-4 bg-white">
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Name</span>
        <p className="text-sm">{name}</p>
      </div>
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Path</span>
        <p className="text-sm text-gray-600">{path}</p>
      </div>
      <div className="mb-3">
        <span className="text-xs font-semibold text-gray-400 uppercase">Description</span>
        {isEditing ? (
          <div className="mt-1">
            <textarea
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              rows={2}
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm resize-none"
              autoFocus
            />
            <div className="flex gap-2 mt-1">
              <button
                onClick={handleSave}
                disabled={updateDescription.isPending}
                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {updateDescription.isPending ? "Saving..." : "Save"}
              </button>
              <button
                onClick={handleCancel}
                className="px-3 py-1 text-xs border border-gray-300 rounded hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 mt-0.5">
            <p className="text-sm text-gray-600 flex-1">
              {description || <span className="text-gray-400">No description</span>}
            </p>
            <button
              onClick={() => { setEditValue(description ?? ""); setIsEditing(true); }}
              className="text-gray-400 hover:text-gray-600 text-sm shrink-0"
              title="Edit description"
            >
              ✏️
            </button>
          </div>
        )}
      </div>
      {createdAt && (
        <div>
          <span className="text-xs font-semibold text-gray-400 uppercase">Registered</span>
          <p className="text-sm text-gray-600">{createdAt}</p>
        </div>
      )}
    </div>
  );
}

// --- Resource Accordion ---

function ResourceAccordion({ projectId, projectPath }: { projectId: string; projectPath: string }) {
  const expandedCategories = useAppStore((s) => s.projectExpandedCategories);
  const toggleCategory = useAppStore((s) => s.toggleProjectCategory);

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      {CATEGORIES.map((cat, i) => (
        <CategorySection
          key={cat.key}
          category={cat.key}
          label={cat.label}
          color={cat.color}
          expanded={expandedCategories.has(cat.key)}
          onToggle={() => toggleCategory(cat.key)}
          projectId={projectId}
          projectPath={projectPath}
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
  projectId,
  projectPath,
  hasBorderTop,
}: {
  category: Category;
  label: string;
  color: string;
  expanded: boolean;
  onToggle: () => void;
  projectId: string;
  projectPath: string;
  hasBorderTop: boolean;
}) {
  const { data: resources = [] } = useResources(category);
  const { data: platforms = [] } = usePlatforms();
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: api.getSettings,
  });

  const supportedPlatforms = platforms.filter((p) => {
    const config = settings?.platforms[p.id];
    return config?.mappings[category] !== undefined;
  });

  // Query install status for all resources in this category (only when expanded)
  const projectRef = [{ id: projectId, path: projectPath }];
  const allResources = flattenResources(resources);
  const installStatusQueries = useAllInstallStatuses(allResources, category, projectRef, expanded);

  // Sort: installed first, then alphabetical
  const sortedResources = sortResources(resources, installStatusQueries, projectId, supportedPlatforms);

  const installedCount = countInstalled(resources, installStatusQueries, projectId, supportedPlatforms);

  const installMutation = useInstallResource();
  const uninstallMutation = useUninstallResource();
  const isToggling = installMutation.isPending || uninstallMutation.isPending;

  const handleToggleInstall = async (platformId: string, resource: Resource) => {
    const statuses = installStatusQueries[resource.rel_path] ?? [];
    const status = statuses.find(
      (s) => s.platform === platformId && s.scope === "project" && s.project_id === projectId,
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
          scope: "project",
          projectPath,
          projectId,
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
              <ProjectResourceCard
                key={resource.id}
                resource={resource}
                projectId={projectId}
                projectPath={projectPath}
                installStatusMap={installStatusQueries}
                supportedPlatforms={supportedPlatforms}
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

// --- Helper functions ---

/** Flatten resources + their children into a single list for install status queries */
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

/** Hook: query install status for each resource, returns a map of rel_path → InstallStatus[] */
function useAllInstallStatuses(
  resources: Resource[],
  category: string,
  projectRef: { id: string; path: string }[],
  enabled: boolean,
): Record<string, InstallStatus[]> {
  // We call useResourceInstallStatus for each resource.
  // Since hooks must be called unconditionally, we pass enabled flag.
  // However, we can't call hooks in a loop with variable length.
  // Instead, we'll use a single query that checks all resources.
  // For now, we use a combined query approach.

  // Actually, we need a different approach since we can't call hooks dynamically.
  // We'll use a single useQuery that calls checkResourceInstalled for each resource.
  const queryResult = useQuery({
    queryKey: ["install-status-batch", category, projectRef[0]?.id, resources.map((r) => r.rel_path).join(",")],
    queryFn: async () => {
      const results: Record<string, InstallStatus[]> = {};
      await Promise.all(
        resources.map(async (r) => {
          const statuses = await api.checkResourceInstalled(r.name, r.rel_path, r.category, projectRef);
          results[r.rel_path] = statuses;
        }),
      );
      return results;
    },
    enabled: enabled && resources.length > 0,
  });

  return queryResult.data ?? {};
}

/** Check if a resource is installed on any supported platform for this project */
function isResourceInstalled(
  resource: Resource,
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): boolean {
  const statuses = statusMap[resource.rel_path] ?? [];
  return platforms.some((p) => {
    const s = statuses.find(
      (st) => st.platform === p.id && st.scope === "project" && st.project_id === projectId,
    );
    return s?.installed ?? false;
  });
}

/** Sort resources: installed first, then alphabetical within each group */
function sortResources(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): Resource[] {
  return [...resources].sort((a, b) => {
    const aInstalled = isResourceInstalled(a, statusMap, projectId, platforms);
    const bInstalled = isResourceInstalled(b, statusMap, projectId, platforms);
    if (aInstalled && !bInstalled) return -1;
    if (!aInstalled && bInstalled) return 1;
    return a.name.localeCompare(b.name);
  });
}

/** Count how many top-level resources are installed on any platform */
function countInstalled(
  resources: Resource[],
  statusMap: Record<string, InstallStatus[]>,
  projectId: string,
  platforms: PlatformStatus[],
): number {
  return resources.filter((r) => isResourceInstalled(r, statusMap, projectId, platforms)).length;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors

- [ ] **Step 3: Run the app and verify visually**

Run: `npm run tauri dev`

Check:
1. Navigate to a project page from the sidebar
2. Verify project info card shows Name, Path, Description (with edit button), Registered
3. Verify four category sections appear below
4. Click to expand a category — resources should load and display
5. Installed resources should appear first
6. Platform icons should reflect install status (colored = installed, gray = not)
7. Click a platform icon to install/uninstall — icon should update
8. Click the pencil icon to edit description — textarea appears, Save/Cancel work
9. Click a resource name to navigate to ResourceDetailPage

- [ ] **Step 4: Commit**

```bash
git add src/pages/ProjectPage.tsx
git commit -m "feat: rewrite ProjectPage with info card, editable description, and resource accordion"
```

---

### Task 8: Manual integration test

**Files:** None (testing only)

- [ ] **Step 1: Delete and re-add a project to test description flow**

1. Open the app with `npm run tauri dev`
2. If you have an existing project, navigate to it — description should show "No description" (existing projects won't have one)
3. Click the pencil icon, type a description, click Save — verify it persists after page reload
4. Add a new project via sidebar "+" button — verify the description textarea appears in the dialog
5. Fill in name, path, and description — verify the project page shows the description

- [ ] **Step 2: Test resource install/uninstall from project page**

1. Navigate to a project page
2. Expand the Skills category
3. Click a Claude Code platform icon on an uninstalled resource — verify it installs (icon turns colored)
4. Verify the resource moves to the top of the list on next render
5. Click the same icon again — verify it uninstalls (icon turns gray)
6. Verify the symlink was actually created/removed: `ls -la <project_path>/.claude/skills/`

- [ ] **Step 3: Test edge cases**

1. Expand Rules category — verify directory rules show children with expand arrow
2. Expand a directory rule — verify children also have platform icons
3. Install a child rule file — verify the symlink path preserves parent directory structure
4. Click a resource name (not the icon) — verify it navigates to ResourceDetailPage
5. Collapse and re-expand a category — verify expand state persists (Zustand)

- [ ] **Step 4: Commit any fixes if needed**

```bash
git add -A
git commit -m "fix: address issues found during integration testing"
```

(Skip this step if no fixes are needed.)

---

### Task 9: Update CLAUDE.md

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Update CLAUDE.md to reflect v0.3.0 changes**

Add a new section to the development progress in CLAUDE.md after the v0.2.2 section:

```markdown
### v0.3.0 项目管理 — 已完成 (2026-04-02)

| 功能 | 说明 |
|------|------|
| Project Description | 项目增加 description 字段（SQLite migration v3），添加时可选填，项目页面支持编辑 |
| ProjectPage 重写 | 项目信息卡（Name/Path/Description/Registered）+ 四分类手风琴 |
| ProjectResourceCard | 新组件，ResourceCard 风格 + 右侧 PlatformIcon 安装/卸载按钮 |
| Project scope 安装 | 安装/卸载固定 project scope，操作 `<project>/.claude/skills/` 等目录 |
| 已安装排序 | 已安装资源排最前，组内按名称字母序 |
| 懒加载 install status | 折叠分类不查询 install status，展开时按需加载 |
```

Also update the ProjectPage entry in the frontend files table:

Change `pages/ProjectPage.tsx` description from "项目详情页（占位）" to "项目详情页（信息卡 + 可编辑 description + 四分类资源手风琴 + 安装/卸载）".

Add `components/project/ProjectResourceCard.tsx` to the frontend files table with description "项目资源卡片（ResourceCard 风格 + PlatformIcon 安装控制）".

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md with v0.3.0 project management features"
```
