# Resource Deletion & Import Overwrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add resource deletion (auto-uninstall symlinks first) and import overwrite (per-item conflict confirmation) to S-Switch.

**Architecture:** Backend gets a safe `delete_resource` that uninstalls all active symlinks before removing source files, plus `check_resource_exists` and an `overwrite` param on `import_from_local`. Frontend gets a `useDeleteResource` hook, a `ResourceDeleteDialog` component, and enhanced `ImportDialog` with per-item overwrite confirmation.

**Tech Stack:** Rust (Tauri 2 commands), React 18, TypeScript, TanStack Query mutations, TailwindCSS v4

---

### Task 1: Backend — Enhance `delete_resource` with auto-uninstall

**Files:**
- Modify: `src-tauri/src/commands.rs:110-118`

- [ ] **Step 1: Rewrite `delete_resource` command**

Replace the existing `delete_resource` function with this implementation:

```rust
#[tauri::command]
pub fn delete_resource(
    state: State<'_, AppState>,
    category: String,
    name: String,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let repo = platform::expand_tilde(&config.repo_path);

    // Determine the resource source path
    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => return Err(format!("Unknown category: {}", category)),
    };
    let source_path = repo.join(dirname).join(&name);

    if !source_path.exists() {
        return Err(format!("Resource not found: {}/{}", category, name));
    }

    // Build a minimal resource to get rel_path and is_dir for install checking
    let rel_path = format!("{}/{}", dirname, name);
    let is_dir = source_path.is_dir();

    // Auto-uninstall all active symlinks across all platforms and scopes
    for (_pid, pconfig) in &config.platforms {
        let is_global = platform::is_global_rule(pconfig, &category, &name);
        if !is_global && !pconfig.mappings.contains_key(&category) {
            continue;
        }

        let sub_path = platform::sub_path_from_rel(&rel_path);

        // Check user scope
        let user_target = if is_global {
            platform::resolve_global_rule_target(pconfig, "user", None)
                .map_err(|e| e.to_string())?
        } else {
            platform::resolve_target_path(pconfig, &category, sub_path, "user", None)
                .map_err(|e| e.to_string())?
        };
        if matches!(
            symlink::check_target(&user_target, &source_path),
            symlink::LinkCheck::AlreadyLinked
        ) {
            let _ = symlink::remove_link(&user_target);
        }

        // Check project scopes (skip global rules)
        if !is_global {
            // Load projects from DB is not available here, so we scan .s-switch config
            // Actually we need to check all project directories from the platforms config
            // The simplest approach: iterate known project paths from config
            // But projects are in SQLite... So we skip project scope uninstall here
            // and document this limitation. Alternatively, we can accept project_paths param.
        }
    }

    // Delete the source file/directory
    if is_dir {
        fs::remove_dir_all(&source_path).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&source_path).map_err(|e| e.to_string())?;
    }

    Ok(())
}
```

**Wait — the above has a problem with project scope.** The `delete_resource` command doesn't have access to the project list (which is in SQLite, managed by the frontend). There are two options:

1. **Accept `project_paths: Vec<ProjectRef>` parameter** (like `check_resource_installed` does) — the frontend already has this data
2. **Only uninstall user-scope symlinks in the backend, handle project scope from the frontend** — more complex

Go with option 1 — it follows the existing `check_resource_installed` pattern exactly.

```rust
#[tauri::command]
pub fn delete_resource(
    state: State<'_, AppState>,
    category: String,
    name: String,
    project_paths: Vec<ProjectRef>,
) -> Result<(), String> {
    let config = state.config.lock().unwrap();
    let repo = platform::expand_tilde(&config.repo_path);

    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => return Err(format!("Unknown category: {}", category)),
    };
    let source_path = repo.join(dirname).join(&name);

    if !source_path.exists() {
        return Err(format!("Resource not found: {}/{}", category, name));
    }

    let rel_path = format!("{}/{}", dirname, name);
    let is_dir = source_path.is_dir();

    // Auto-uninstall all active symlinks
    for (_pid, pconfig) in &config.platforms {
        let is_global = platform::is_global_rule(pconfig, &category, &name);
        if !is_global && !pconfig.mappings.contains_key(&category) {
            continue;
        }

        let sub_path = platform::sub_path_from_rel(&rel_path);

        // User scope
        let user_target = if is_global {
            platform::resolve_global_rule_target(pconfig, "user", None)
                .map_err(|e| e.to_string())?
        } else {
            platform::resolve_target_path(pconfig, &category, sub_path, "user", None)
                .map_err(|e| e.to_string())?
        };
        if matches!(
            symlink::check_target(&user_target, &source_path),
            symlink::LinkCheck::AlreadyLinked
        ) {
            let _ = symlink::remove_link(&user_target);
        }

        // Project scopes (skip global rules)
        if !is_global {
            for proj in &project_paths {
                let proj_target = platform::resolve_target_path(
                    pconfig, &category, sub_path, "project", Some(&proj.path),
                ).map_err(|e| e.to_string())?;
                if matches!(
                    symlink::check_target(&proj_target, &source_path),
                    symlink::LinkCheck::AlreadyLinked
                ) {
                    let _ = symlink::remove_link(&proj_target);
                }
            }
        }
    }

    // Delete source
    if is_dir {
        fs::remove_dir_all(&source_path).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&source_path).map_err(|e| e.to_string())?;
    }

    Ok(())
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully (no errors)

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat: enhance delete_resource to auto-uninstall symlinks before deletion"
```

---

### Task 2: Backend — Add `check_resource_exists` command

**Files:**
- Modify: `src-tauri/src/commands.rs` (add new command after `import_from_local`)

- [ ] **Step 1: Add `check_resource_exists` command**

Add this function after the `import_from_local` function (around line 448):

```rust
#[tauri::command]
pub fn check_resource_exists(
    state: State<'_, AppState>,
    category: String,
    name: String,
) -> bool {
    let config = state.config.lock().unwrap();
    let repo = platform::expand_tilde(&config.repo_path);

    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => return false,
    };
    repo.join(dirname).join(&name).exists()
}
```

- [ ] **Step 2: Register new command in lib.rs**

In `src-tauri/src/lib.rs`, add `commands::check_resource_exists` to the `generate_handler!` macro, after `commands::import_from_local` (around line 72):

```rust
commands::import_from_local,
commands::check_resource_exists,
```

- [ ] **Step 3: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs
git commit -m "feat: add check_resource_exists command for import conflict detection"
```

---

### Task 3: Backend — Add `overwrite` parameter to `import_from_local`

**Files:**
- Modify: `src-tauri/src/commands.rs:413-448`

- [ ] **Step 1: Modify `import_from_local` to support overwrite**

Replace the `import_from_local` function:

```rust
#[tauri::command]
pub fn import_from_local(
    state: State<'_, AppState>,
    source_path: String,
    category: String,
    overwrite: Option<bool>,
) -> Result<String, String> {
    let config = state.config.lock().unwrap();
    let source = std::path::PathBuf::from(&source_path);
    let repo = platform::expand_tilde(&config.repo_path);

    let dirname = match category.as_str() {
        "skill" => "skills",
        "agent" => "agents",
        "rule" => "rules",
        "command" => "commands",
        _ => return Err(format!("Unknown category: {}", category)),
    };

    let name = source
        .file_name()
        .ok_or("Invalid source path")?
        .to_string_lossy()
        .to_string();
    let target = repo.join(dirname).join(&name);

    if target.exists() {
        if overwrite.unwrap_or(false) {
            // Remove existing resource before overwriting
            if target.is_dir() {
                fs::remove_dir_all(&target).map_err(|e| e.to_string())?;
            } else {
                fs::remove_file(&target).map_err(|e| e.to_string())?;
            }
        } else {
            return Err(format!("Resource already exists: {}", name));
        }
    }

    if source.is_dir() {
        copy_dir_recursive(&source, &target).map_err(|e| e.to_string())?;
    } else {
        fs::copy(&source, &target).map_err(|e| e.to_string())?;
    }

    Ok(name)
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | head -30`
Expected: Compiles successfully

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat: add overwrite parameter to import_from_local command"
```

---

### Task 4: Frontend — Update `tauri.ts` API layer

**Files:**
- Modify: `src/lib/tauri.ts`

- [ ] **Step 1: Update API wrappers**

Make these changes to `src/lib/tauri.ts`:

1. Replace line 10 (`deleteResource`):
```typescript
  deleteResource: (category: string, name: string, projectPaths: ProjectRef[]) =>
    invoke<void>("delete_resource", { category, name, projectPaths }),
```

2. Replace line 20 (`importFromLocal`):
```typescript
  importFromLocal: (sourcePath: string, category: string, overwrite?: boolean) =>
    invoke<string>("import_from_local", { sourcePath, category, overwrite: overwrite ?? null }),
```

3. Add `checkResourceExists` after `importFromLocal`:
```typescript
  checkResourceExists: (category: string, name: string) =>
    invoke<boolean>("check_resource_exists", { category, name }),
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: No new errors (the 2 pre-existing errors in metadata.ts are expected)

- [ ] **Step 3: Commit**

```bash
git add src/lib/tauri.ts
git commit -m "feat: update API wrappers for delete_resource, import_from_local overwrite, check_resource_exists"
```

---

### Task 5: Frontend — Add `useDeleteResource` hook

**Files:**
- Modify: `src/hooks/useResources.ts`

- [ ] **Step 1: Add the delete mutation hook**

Append this to `src/hooks/useResources.ts`:

```typescript
import { useMutation } from "@tanstack/react-query";
import type { ProjectRef } from "../lib/types";

export function useDeleteResource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: { category: string; name: string; projectPaths: ProjectRef[] }) => {
      await api.deleteResource(params.category, params.name, params.projectPaths);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["install-status"] });
    },
  });
}
```

Note: `useMutation` is not yet imported in this file — add it to the existing import from `@tanstack/react-query`. The `ProjectRef` type import is new. `api` is already imported.

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useResources.ts
git commit -m "feat: add useDeleteResource hook with cache invalidation"
```

---

### Task 6: Frontend — Create `ResourceDeleteDialog` component

**Files:**
- Create: `src/components/resource/ResourceDeleteDialog.tsx`

- [ ] **Step 1: Create the delete confirmation dialog**

Create `src/components/resource/ResourceDeleteDialog.tsx`:

```typescript
import { useState } from "react";

interface Props {
  resourceName: string;
  category: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function ResourceDeleteDialog({ resourceName, category, onClose, onConfirm }: Props) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">Delete Resource</h2>
        <p className="text-sm text-gray-700 mb-3">
          Are you sure you want to permanently delete{" "}
          <strong>{resourceName}</strong> ({category})?
        </p>
        <p className="text-sm text-gray-500 mb-3">
          Any installed symlinks will be automatically removed.
        </p>
        <div className="flex items-center gap-2 mb-4">
          <input
            type="checkbox"
            id="confirm-delete-resource"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300"
          />
          <label htmlFor="confirm-delete-resource" className="text-sm text-gray-700">
            I understand this action cannot be undone
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/resource/ResourceDeleteDialog.tsx
git commit -m "feat: add ResourceDeleteDialog confirmation component"
```

---

### Task 7: Frontend — Add delete to `ResourceDetailPage`

**Files:**
- Modify: `src/pages/ResourceDetailPage.tsx`

- [ ] **Step 1: Add delete state, hook, and dialog to ResourceDetailPage**

Add imports at the top of `ResourceDetailPage.tsx`:

```typescript
import { useDeleteResource } from "../hooks/useResources";
import { ResourceDeleteDialog } from "../components/resource/ResourceDeleteDialog";
```

Add state and hook inside the component function, after `const isToggling = ...` (around line 117):

```typescript
  const deleteMutation = useDeleteResource();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
```

Add the delete handler after `handleSaveContent`:

```typescript
  const handleDelete = async () => {
    if (!resource) return;
    try {
      await deleteMutation.mutateAsync({
        category: resource.category,
        name: resource.name,
        projectPaths: projectRefs,
      });
      showToast(`${resource.name} deleted`, "success");
      navigate(-1);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Delete failed: ${msg}`, "error");
    }
  };
```

Add a delete button in the header area, after the repo_id badge (around line 169), and hide it for repo-sourced resources:

```tsx
        {!resource.repo_id && (
          <button
            onClick={() => setShowDeleteDialog(true)}
            className="ml-auto text-sm text-red-500 hover:text-red-700 border border-red-300 rounded-md px-2 py-0.5 hover:bg-red-50"
          >
            Delete
          </button>
        )}
```

Add the dialog render at the end of the component, after the closing `</div>` of the main return but before the final closing fragment:

```tsx
      {showDeleteDialog && resource && (
        <ResourceDeleteDialog
          resourceName={resource.name}
          category={resource.category}
          onClose={() => setShowDeleteDialog(false)}
          onConfirm={() => { setShowDeleteDialog(false); handleDelete(); }}
        />
      )}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/pages/ResourceDetailPage.tsx
git commit -m "feat: add delete button to ResourceDetailPage"
```

---

### Task 8: Frontend — Add delete to `ResourceCard`

**Files:**
- Modify: `src/components/resource/ResourceCard.tsx`

- [ ] **Step 1: Add delete button to ResourceCard**

Add imports to `ResourceCard.tsx`:

```typescript
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "../../stores/appStore";
import { useDeleteResource } from "../../hooks/useResources";
import { api } from "../../lib/tauri";
import type { Resource } from "../../lib/types";
import { ResourceDeleteDialog } from "./ResourceDeleteDialog";
```

Add state and hook inside the component, after existing hooks:

```typescript
  const [showDelete, setShowDelete] = useState(false);
  const deleteMutation = useDeleteResource();
  const { data: projects = [] } = useQuery({ queryKey: ["projects"], queryFn: () => api.listProjects() });
```

Note: Need to check what `api.listProjects` is called — let me check. Looking at the existing codebase, the projects are fetched via the SQLite frontend helper in `useProjects`. But for `ResourceCard`, we need project refs. The simplest approach is to just navigate to the detail page for delete. But the user explicitly asked for delete on the card.

The cleanest approach: add a callback prop `onDeleteClick` to `ResourceCard` so the parent page can manage the delete dialog. But this changes the component interface. Alternatively, inline the dialog in the card.

Let's go with the callback approach — it's cleaner and avoids the card importing project data it doesn't need.

**Revised approach**: Add an `onDelete` optional callback prop to `ResourceCard`. When provided, show the delete button. The parent (`ResourceList` or `ResourcesPage`) manages the actual delete dialog.

Update `ResourceCard.tsx`:

```typescript
interface ResourceCardProps {
  resource: Resource;
  onDelete?: (resource: Resource) => void;
}
```

Add the delete button in the main row, right side, before the closing `</div>` of the row:

```tsx
        {!resource.repo_id && onDelete && (
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(resource); }}
            className="text-gray-300 hover:text-red-500 transition-colors shrink-0 p-1"
            title="Delete"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
          </button>
        )}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/components/resource/ResourceCard.tsx
git commit -m "feat: add delete button to ResourceCard (only for non-repo resources)"
```

---

### Task 9: Frontend — Wire delete dialog into `ResourcesPage`

**Files:**
- Modify: `src/pages/ResourcesPage.tsx`

- [ ] **Step 1: Add delete dialog management to ResourcesPage**

Add imports to `ResourcesPage.tsx`:

```typescript
import { useDeleteResource } from "../hooks/useResources";
import { ResourceDeleteDialog } from "../components/resource/ResourceDeleteDialog";
import { useProjects } from "../hooks/useProjects";
import type { Resource } from "../lib/types";
```

Add state and hook inside the component, after existing state:

```typescript
  const deleteMutation = useDeleteResource();
  const { data: projects = [] } = useProjects();
  const [deleteTarget, setDeleteTarget] = useState<Resource | null>(null);
```

Add delete handler:

```typescript
  const handleDeleteResource = async () => {
    if (!deleteTarget) return;
    const projectRefs = projects.map((p) => ({ id: p.id, path: p.path }));
    try {
      await deleteMutation.mutateAsync({
        category: deleteTarget.category,
        name: deleteTarget.name,
        projectPaths: projectRefs,
      });
      showToast(`${deleteTarget.name} deleted`, "success");
      setDeleteTarget(null);
      await refresh();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Delete failed: ${msg}`, "error");
    }
  };
```

Update `<ResourceList>` to pass the `onDelete` prop:

```tsx
      <ResourceList resources={sortedResources} isLoading={isLoading} onDelete={(r) => setDeleteTarget(r)} />
```

Add delete dialog render after `SkillAddDialog`:

```tsx
      {deleteTarget && (
        <ResourceDeleteDialog
          resourceName={deleteTarget.name}
          category={deleteTarget.category}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteResource}
        />
      )}
```

- [ ] **Step 2: Update `ResourceList` to pass `onDelete` prop**

Read `src/components/resource/ResourceList.tsx` and add the `onDelete` prop to its interface, passing it through to each `ResourceCard`.

The `ResourceList` component likely looks like:

```typescript
interface ResourceListProps {
  resources: Resource[];
  isLoading: boolean;
  onDelete?: (resource: Resource) => void;
}
```

And pass it to `ResourceCard`:

```tsx
<ResourceCard resource={resource} onDelete={onDelete} />
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 4: Commit**

```bash
git add src/pages/ResourcesPage.tsx src/components/resource/ResourceList.tsx
git commit -m "feat: wire ResourceDeleteDialog into ResourcesPage via ResourceCard"
```

---

### Task 10: Frontend — Create `ResourceOverwriteDialog` component

**Files:**
- Create: `src/components/resource/ResourceOverwriteDialog.tsx`

- [ ] **Step 1: Create the overwrite confirmation dialog**

Create `src/components/resource/ResourceOverwriteDialog.tsx`:

```typescript
interface Props {
  resourceName: string;
  sourcePath: string;
  onSkip: () => void;
  onOverwrite: () => void;
}

export function ResourceOverwriteDialog({ resourceName, sourcePath, onSkip, onOverwrite }: Props) {
  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md">
        <h2 className="text-lg font-semibold text-amber-600 mb-2">Resource Already Exists</h2>
        <p className="text-sm text-gray-700 mb-1">
          <strong>{resourceName}</strong> already exists in your resources.
        </p>
        <p className="text-sm text-gray-500 mb-4 break-all">
          New source: {sourcePath}
        </p>
        <p className="text-sm text-gray-600 mb-4">
          Do you want to overwrite it with the new file?
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onSkip}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Skip
          </button>
          <button
            onClick={onOverwrite}
            className="px-4 py-2 text-sm bg-amber-600 text-white rounded-md hover:bg-amber-700"
          >
            Overwrite
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/resource/ResourceOverwriteDialog.tsx
git commit -m "feat: add ResourceOverwriteDialog for import conflict resolution"
```

---

### Task 11: Frontend — Enhance `ImportDialog` with overwrite support

**Files:**
- Modify: `src/components/resource/ImportDialog.tsx`

- [ ] **Step 1: Rewrite the import flow in ImportDialog**

Replace `ImportDialog.tsx` with the enhanced version that handles conflicts:

```typescript
import { useState, useCallback } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import { ResourceOverwriteDialog } from "./ResourceOverwriteDialog";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  defaultCategory?: Category;
}

interface PendingConflict {
  sourcePath: string;
  name: string;
}

export function ImportDialog({ onClose, onSuccess, defaultCategory }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>(defaultCategory || "skill");
  const [sourcePaths, setSourcePaths] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Overwrite state
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const [pendingConflicts, setPendingConflicts] = useState<PendingConflict[]>([]);
  const [stats, setStats] = useState({ imported: 0, overwritten: 0, skipped: 0 });

  const handleBrowse = async (directory: boolean) => {
    const selected = await open({ directory, multiple: true });
    if (selected) {
      const paths = Array.isArray(selected) ? selected : [selected];
      setSourcePaths((prev) => [...prev, ...paths.filter((p) => !prev.includes(p))]);
    }
  };

  const removePath = (path: string) => {
    setSourcePaths((prev) => prev.filter((p) => p !== path));
  };

  const resolveName = (path: string): string => {
    return path.split("/").pop() || path;
  };

  const handleOverwrite = useCallback(async () => {
    if (!conflict) return;
    try {
      await api.importFromLocal(conflict.sourcePath, category, true);
      setStats((prev) => ({ ...prev, overwritten: overwritten + 1 }));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
      setError(`Overwrite failed for ${conflict.name}: ${msg}`);
      setStats((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    }
    setConflict(null);
  }, [conflict, category]);

  // ... etc
```

Wait — there's a bug with the `overwritten` variable in the `setStats` callback. Let me write the full correct implementation:

```typescript
import { useState, useCallback } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api } from "../../lib/tauri";
import { ResourceOverwriteDialog } from "./ResourceOverwriteDialog";
import type { Category } from "../../lib/types";

interface ImportDialogProps {
  onClose: () => void;
  onSuccess: () => void;
  defaultCategory?: Category;
}

interface PendingConflict {
  sourcePath: string;
  name: string;
}

export function ImportDialog({ onClose, onSuccess, defaultCategory }: ImportDialogProps) {
  const [category, setCategory] = useState<Category>(defaultCategory || "skill");
  const [sourcePaths, setSourcePaths] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Overwrite flow state
  const [conflict, setConflict] = useState<PendingConflict | null>(null);
  const [pendingConflicts, setPendingConflicts] = useState<PendingConflict[]>([]);
  const [stats, setStats] = useState({ imported: 0, overwritten: 0, skipped: 0 });
  const [done, setDone] = useState(false);

  const handleBrowse = async (directory: boolean) => {
    const selected = await open({ directory, multiple: true });
    if (selected) {
      const paths = Array.isArray(selected) ? selected : [selected];
      setSourcePaths((prev) => [...prev, ...paths.filter((p) => !prev.includes(p))]);
    }
  };

  const removePath = (path: string) => {
    setSourcePaths((prev) => prev.filter((p) => p !== path));
  };

  const processNextConflict = useCallback(() => {
    setPendingConflicts((prev) => {
      const [next, ...rest] = prev;
      if (next) {
        setConflict(next);
      } else {
        setDone(true);
      }
      return rest;
    });
  }, []);

  const handleSkip = useCallback(() => {
    setStats((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    setConflict(null);
    processNextConflict();
  }, [processNextConflict]);

  const handleOverwrite = useCallback(async () => {
    if (!conflict) return;
    try {
      await api.importFromLocal(conflict.sourcePath, category, true);
      setStats((prev) => ({ ...prev, overwritten: prev.overwritten + 1 }));
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
      setError(`Overwrite failed for ${conflict.name}: ${msg}`);
      setStats((prev) => ({ ...prev, skipped: prev.skipped + 1 }));
    }
    setConflict(null);
    processNextConflict();
  }, [conflict, category, processNextConflict]);

  const handleImport = async () => {
    if (sourcePaths.length === 0) return;
    setLoading(true);
    setError(null);
    setStats({ imported: 0, overwritten: 0, skipped: 0 });
    setDone(false);

    // Phase 1: Check for conflicts
    const newItems: string[] = [];
    const conflicts: PendingConflict[] = [];
    for (const path of sourcePaths) {
      const name = path.split("/").pop() || path;
      const exists = await api.checkResourceExists(category, name);
      if (exists) {
        conflicts.push({ sourcePath: path, name });
      } else {
        newItems.push(path);
      }
    }

    // Phase 2: Import non-conflicting items immediately
    const errors: string[] = [];
    let imported = 0;
    for (const path of newItems) {
      try {
        await api.importFromLocal(path, category);
        imported++;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Import failed";
        const name = path.split("/").pop() || path;
        errors.push(`${name}: ${msg}`);
      }
    }

    setStats((prev) => ({ ...prev, imported }));
    setLoading(false);

    if (errors.length > 0) {
      setError(errors.join("\n"));
    }

    // Phase 3: Handle conflicts one by one
    if (conflicts.length > 0) {
      setPendingConflicts(conflicts);
      const [first, ...rest] = conflicts;
      setConflict(first);
      setPendingConflicts(rest);
    } else {
      // No conflicts — done immediately
      if (imported > 0) onSuccess();
      else if (errors.length > 0) {
        // Only errors, keep dialog open
      }
    }
  };

  // When all conflicts are resolved
  const hasActivity = stats.imported > 0 || stats.overwritten > 0 || stats.skipped > 0;
  if (done && hasActivity) {
    const parts: string[] = [];
    if (stats.imported > 0) parts.push(`${stats.imported} imported`);
    if (stats.overwritten > 0) parts.push(`${stats.overwritten} overwritten`);
    if (stats.skipped > 0) parts.push(`${stats.skipped} skipped`);
    return (
      <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md text-center">
          <h2 className="text-lg font-semibold text-green-600 mb-2">Import Complete</h2>
          <p className="text-sm text-gray-700 mb-4">{parts.join(", ")}</p>
          <button
            onClick={() => { onSuccess(); }}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  const browseLabel = (directory: boolean) =>
    directory ? "Browse Directories" : "Browse Files";

  const isConflictPhase = conflict !== null;

  return (
    <>
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-6">
          <h3 className="text-lg font-semibold mb-4">Import Resource</h3>

          {/* Category selector — only show on ALL page */}
          {!defaultCategory && !isConflictPhase && (
            <>
              <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as Category);
                  setSourcePaths([]);
                  setError(null);
                }}
                className="w-full border border-gray-300 rounded-md px-3 py-2 mb-4 text-sm"
              >
                <option value="skill">Skill (directory)</option>
                <option value="agent">Agent (file)</option>
                <option value="rule">Rule (file or directory)</option>
                <option value="command">Command (file)</option>
              </select>
            </>
          )}

          {/* Browse + file list — hide during conflict resolution */}
          {!isConflictPhase && (
            <>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Select {category === "skill" ? "directories" : category === "rule" ? "files or directories" : "files"}
              </label>
              <div className="flex gap-2 mb-3">
                {category === "rule" ? (
                  <>
                    <button onClick={() => handleBrowse(false)} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                      {browseLabel(false)}
                    </button>
                    <button onClick={() => handleBrowse(true)} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                      {browseLabel(true)}
                    </button>
                  </>
                ) : (
                  <button onClick={() => handleBrowse(category === "skill")} className="px-3 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                    {browseLabel(category === "skill")}
                  </button>
                )}
              </div>

              {sourcePaths.length > 0 && (
                <div className="mb-4 max-h-40 overflow-y-auto border border-gray-200 rounded-md divide-y divide-gray-100">
                  {sourcePaths.map((p) => (
                    <div key={p} className="flex items-center justify-between px-3 py-2 text-sm group hover:bg-gray-50">
                      <span className="truncate flex-1 text-gray-700" title={p}>
                        {p.split("/").pop()}
                      </span>
                      <button onClick={() => removePath(p)} className="ml-2 text-gray-400 hover:text-red-500 shrink-0" title="Remove">
                        &times;
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sourcePaths.length === 0 && (
                <p className="mb-4 text-sm text-gray-400">No files selected</p>
              )}
            </>
          )}

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-sm text-red-700 whitespace-pre-line">
              {error}
            </div>
          )}

          {!isConflictPhase && (
            <div className="flex justify-end gap-2">
              <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-300 rounded-md hover:bg-gray-50">
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={loading || sourcePaths.length === 0}
                className="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? "Importing..." : `Import ${sourcePaths.length > 0 ? `(${sourcePaths.length})` : ""}`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Overwrite dialog — rendered on top */}
      {conflict && (
        <ResourceOverwriteDialog
          resourceName={conflict.name}
          sourcePath={conflict.sourcePath}
          onSkip={handleSkip}
          onOverwrite={handleOverwrite}
        />
      )}
    </>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`

- [ ] **Step 3: Commit**

```bash
git add src/components/resource/ImportDialog.tsx
git commit -m "feat: add per-item overwrite confirmation to ImportDialog"
```

---

### Task 12: Manual test & final verification

**Files:** None (testing only)

- [ ] **Step 1: Start the dev server**

Run: `npm run tauri dev`

- [ ] **Step 2: Test resource deletion**

1. Import a test resource (any category)
2. Install it on at least one platform
3. Go to resource detail page → click Delete → confirm → verify symlink is removed and resource file is deleted
4. Go to resources list → hover over a non-repo resource → click trash icon → confirm → verify it works
5. Verify repo-sourced resources do NOT show delete button

- [ ] **Step 3: Test import overwrite**

1. Import a test resource
2. Try importing the same file again → should show overwrite dialog
3. Click "Skip" → verify original is unchanged
4. Try again → click "Overwrite" → verify resource is updated
5. Test batch import with mix of new and existing resources → verify new ones import immediately, conflicts shown one by one
6. Verify summary toast shows correct counts

- [ ] **Step 4: Final commit**

```bash
git add -A
git status  # verify no unexpected changes
```
