# Resource Deletion & Import Overwrite Design

Date: 2026-04-20

## Overview

Two features for the resource management system:
1. **Resource deletion**: Delete skills/agents/rules/commands from `~/.s-switch/`, auto-uninstalling any active symlinks first
2. **Import overwrite**: When importing resources that already exist, prompt the user to skip or overwrite

## Feature 1: Resource Deletion

### Backend

**Modify `delete_resource`** (`commands.rs`):

Change signature from `(rel_path: String)` to `(category: String, name: String)`.

Flow:
1. Resolve source path: `{repo_path}/{category}/{name}` (and `{repo_path}/{category}/{name}.md` for file types)
2. Call `check_resource_installed(category, name, projects)` to find all active installations across all platforms and scopes
3. For each active installation, call `symlink::remove_link` to uninstall the symlink
4. Delete the source file or directory (`fs::remove_file` or `fs::remove_dir_all`)
5. Return `Ok(())`

Error cases:
- Source path does not exist → `AppError::NotFound`
- Filesystem deletion fails → `AppError::Io`

### Frontend

**New hook** (`useResources.ts`):
```typescript
useDeleteResource() → useMutation<{ category: string; name: string }, Error>
```
- `onSuccess`: invalidate `["resources"]` and `["install-status"]` queries

**New component** (`ResourceDeleteDialog.tsx`):
- Props: `open`, `resourceName`, `category`, `onConfirm`, `onClose`
- Simple confirm dialog with warning message
- Shows resource name and category
- "Cancel" and "Delete" buttons (Delete is destructive styling)

**UI entry points**:
1. `ResourceDetailPage.tsx`: Add delete button in the action bar area
2. `ResourceCard.tsx`: Add a small trash icon button on hover (with `e.stopPropagation()` to prevent card click navigation)

**API layer** (`tauri.ts`):
- Update `deleteResource(category, name)` signature to match new backend

### Deletion does NOT:
- Delete resources that came from repos (clone or local) — only user-imported resources in `{repo_path}/{category}/` are deletable
- Touch any database records (resources/installations tables are unused)

## Feature 2: Import Overwrite

### Backend

**New command** `check_resource_exists` (`commands.rs`):
```
check_resource_exists(category: String, name: String) -> bool
```
- Checks if `{repo_path}/{category}/{name}` exists (file or directory)
- Simple filesystem check, no scan needed

**Modify `import_from_local`** (`commands.rs`):
- Add `overwrite: bool` parameter (default `false`)
- When `overwrite=false` and resource exists → return existing error `"Resource already exists: {name}"`
- When `overwrite=true` and resource exists → delete old resource first, then copy new one

### Frontend

**Modify `ImportDialog.tsx`** import flow:

Current flow: select files → import all
New flow:
1. User selects files → click import
2. **Pre-check phase**: For each selected file, call `check_resource_exists(category, name)` in parallel
3. Separate into two lists: `newItems` (no conflict) and `conflicts` (already exist)
4. Import all `newItems` immediately
5. For each `conflicts` item, show a per-item confirm dialog:
   - Resource name
   - Source path of the new file
   - "Skip" and "Overwrite" buttons
6. "Overwrite" → call `importFromLocal(path, category, true)`
7. "Skip" → do nothing, move to next conflict

**New component** (`ResourceOverwriteDialog.tsx`):
- Props: `open`, `resourceName`, `sourcePath`, `onSkip`, `onOverwrite`
- Lightweight dialog with skip/overwrite buttons
- Auto-advances to next conflict after user choice

### UX details:
- No conflict → import proceeds silently (same as current behavior)
- Toast notification after import completes with summary: "Imported 3, Overwritten 2, Skipped 1"
- Per-item dialog means user sees each conflict individually, can make informed decisions

## Non-Goals

- No batch overwrite (all/skip all) — keep it simple with per-item confirmation
- No undo for deletion — deletion is permanent
- No soft-delete or trash — direct filesystem removal
- No repo resource deletion — resources from clone/local repos are managed at the repo level
