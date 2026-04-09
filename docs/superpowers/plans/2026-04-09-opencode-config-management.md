# OpenCode Config Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OpenCode config profile management with dual sub-tabs for `opencode.json` and `oh-my-opencode.json`, each with independent profile lists and specialized editors.

**Architecture:** Extend the existing config profile backend with a single new `live_config_path()` mapping for `opencode_oh_my`. On the frontend, refactor `ConfigPanel` to dispatch by platform — Claude Code renders existing editor, OpenCode renders sub-tab bar with `OpenCodeConfigEditor` and `OhMyOpenCodeEditor`. All existing hooks, ProfileList, and Tauri commands are reused as-is.

**Tech Stack:** Tauri 2.x (Rust), React 18, TypeScript, TailwindCSS v4, Zustand, TanStack Query

---

### Task 1: Backend — Extend `live_config_path()` for `opencode_oh_my`

**Files:**
- Modify: `src-tauri/src/config_profile.rs:20-29`

- [ ] **Step 1: Update `live_config_path()` to handle `opencode_oh_my`**

The current code looks up the platform by `platform_id`, which won't work for `opencode_oh_my` since it's not a real platform. Change the function to handle this virtual config type by mapping it to the `opencode` platform's `user_config_dir`.

```rust
/// Get the config file path for the platform's live config (e.g. ~/.claude/settings.json)
fn live_config_path(platform_id: &str, config: &crate::models::AppConfig) -> Result<PathBuf, AppError> {
    // opencode_oh_my is a virtual config type — use opencode platform's dir
    let (real_platform_id, config_file) = match platform_id {
        "claude_code" => ("claude_code", "settings.json"),
        "opencode" => ("opencode", "opencode.json"),
        "opencode_oh_my" => ("opencode", "oh-my-opencode.json"),
        _ => return Err(AppError::Config(format!("Unknown config file for platform: {}", platform_id))),
    };
    let platform = config.platforms.get(real_platform_id)
        .ok_or_else(|| AppError::NotFound(format!("Platform not found: {}", real_platform_id)))?;
    Ok(platform::expand_tilde(&platform.user_config_dir).join(config_file))
}
```

- [ ] **Step 2: Verify Rust compiles**

Run: `cargo build --manifest-path src-tauri/Cargo.toml 2>&1 | tail -5`
Expected: `Finished` with no errors

- [ ] **Step 3: Commit**

```bash
git add src-tauri/src/config_profile.rs
git commit -m "feat: support opencode_oh_my config type in live_config_path"
```

---

### Task 2: Zustand Store — Add `opencodeConfigSubTab` state

**Files:**
- Modify: `src/stores/appStore.ts`

- [ ] **Step 1: Add sub-tab state to AppState interface and store**

Add after the `platformActiveTab` / `setPlatformActiveTab` entries:

```typescript
// In AppState interface, add:
opencodeConfigSubTab: "opencode" | "opencode_oh_my";
setOpencodeConfigSubTab: (tab: "opencode" | "opencode_oh_my") => void;

// In create<AppState>((set) => ({...})), add:
opencodeConfigSubTab: "opencode",
setOpencodeConfigSubTab: (tab) => set({ opencodeConfigSubTab: tab }),
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add src/stores/appStore.ts
git commit -m "feat: add opencodeConfigSubTab state to appStore"
```

---

### Task 3: Refactor `ConfigPanel` — Platform-aware dispatch with sub-tabs

**Files:**
- Modify: `src/components/config/ConfigPanel.tsx`

- [ ] **Step 1: Extract Claude Code panel logic into internal component**

Refactor `ConfigPanel` so the existing logic (init, profiles, save/delete/apply, ProfileList + ConfigEditor) is wrapped in a reusable inner component `ConfigPanelInner` that accepts a `configType` string. This avoids duplicating hooks for each OpenCode sub-tab.

Replace the entire file with:

```tsx
import { useState, useEffect } from "react";
import { ProfileList } from "./ProfileList";
import { ConfigEditor } from "./ConfigEditor";
import { OpenCodeConfigEditor } from "./OpenCodeConfigEditor";
import { OhMyOpenCodeEditor } from "./OhMyOpenCodeEditor";
import {
  useInitConfigProfiles,
  useConfigProfiles,
  useSaveConfigProfile,
  useDeleteConfigProfile,
  useApplyConfigProfile,
} from "../../hooks/useConfigProfiles";
import { useAppStore } from "../../stores/appStore";

interface ConfigPanelProps {
  platformId: string;
}

/** Inner panel: one profile list + one editor, driven by configType */
function ConfigPanelInner({
  configType,
  EditorComponent,
}: {
  configType: string;
  EditorComponent: typeof ConfigEditor;
}) {
  const { data: meta, isLoading: metaLoading } = useInitConfigProfiles(configType);
  const { data: profiles = [], isLoading: profilesLoading } = useConfigProfiles(
    configType,
    !!meta,
  );

  const [selectedProfile, setSelectedProfile] = useState("");

  const saveMutation = useSaveConfigProfile(configType);
  const deleteMutation = useDeleteConfigProfile(configType);
  const applyMutation = useApplyConfigProfile(configType);

  useEffect(() => {
    if (profiles.length === 0) return;
    const exists = profiles.some((p) => p.name === selectedProfile);
    if (!exists) {
      const active = profiles.find((p) => p.is_active);
      setSelectedProfile(active?.name || profiles[0].name);
    }
  }, [profiles, selectedProfile]);

  if (metaLoading || profilesLoading) {
    return <p className="text-sm text-gray-400 py-4">Loading config profiles...</p>;
  }

  const currentProfile = profiles.find((p) => p.name === selectedProfile);

  const handleCreate = async (name: string) => {
    await saveMutation.mutateAsync({ profileName: name, content: "{}" });
    setSelectedProfile(name);
  };

  const handleSave = async (content: string) => {
    if (!selectedProfile) return;
    await saveMutation.mutateAsync({ profileName: selectedProfile, content });
  };

  const handleApply = async () => {
    if (!selectedProfile) return;
    await applyMutation.mutateAsync(selectedProfile);
  };

  const handleDuplicate = async (newName: string) => {
    if (!currentProfile) return;
    await saveMutation.mutateAsync({ profileName: newName, content: currentProfile.content });
    setSelectedProfile(newName);
  };

  const handleDelete = async () => {
    if (!selectedProfile) return;
    if (!confirm(`Delete profile "${selectedProfile}"?`)) return;
    await deleteMutation.mutateAsync(selectedProfile);
  };

  return (
    <div className="flex gap-4">
      <ProfileList
        profiles={profiles}
        selectedProfile={selectedProfile}
        onSelect={setSelectedProfile}
        onCreate={handleCreate}
      />
      {currentProfile ? (
        <EditorComponent
          profile={currentProfile}
          onSave={handleSave}
          onApply={handleApply}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          isSaving={saveMutation.isPending}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
          Select a profile to edit
        </div>
      )}
    </div>
  );
}

const SUB_TABS = [
  { key: "opencode" as const, label: "OpenCode Config" },
  { key: "opencode_oh_my" as const, label: "oh-my-opencode" },
];

export function ConfigPanel({ platformId }: ConfigPanelProps) {
  // Claude Code: render directly
  if (platformId === "claude_code") {
    return <ConfigPanelInner configType="claude_code" EditorComponent={ConfigEditor} />;
  }

  // OpenCode: sub-tabs
  const subTab = useAppStore((s) => s.opencodeConfigSubTab);
  const setSubTab = useAppStore((s) => s.setOpencodeConfigSubTab);

  const EditorComponent = subTab === "opencode" ? OpenCodeConfigEditor : OhMyOpenCodeEditor;

  return (
    <div>
      <div className="flex gap-1 mb-4">
        {SUB_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setSubTab(tab.key)}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
              subTab === tab.key
                ? "bg-blue-500 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <ConfigPanelInner
        key={subTab}
        configType={subTab}
        EditorComponent={EditorComponent as typeof ConfigEditor}
      />
    </div>
  );
}
```

Note: This imports `OpenCodeConfigEditor` and `OhMyOpenCodeEditor` which don't exist yet. We'll create placeholder files next so TypeScript doesn't break, then implement them in Tasks 4 and 5.

- [ ] **Step 2: Create placeholder `OpenCodeConfigEditor`**

Create `src/components/config/OpenCodeConfigEditor.tsx` with a minimal stub that matches the `ConfigEditor` props interface:

```tsx
import type { ConfigProfile } from "../../lib/types";

interface OpenCodeConfigEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

export function OpenCodeConfigEditor({ profile }: OpenCodeConfigEditorProps) {
  return (
    <div className="flex-1 min-w-0">
      <p className="text-sm text-gray-400">OpenCode Config Editor — TODO (profile: {profile.name})</p>
    </div>
  );
}
```

- [ ] **Step 3: Create placeholder `OhMyOpenCodeEditor`**

Create `src/components/config/OhMyOpenCodeEditor.tsx` with same stub pattern:

```tsx
import type { ConfigProfile } from "../../lib/types";

interface OhMyOpenCodeEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

export function OhMyOpenCodeEditor({ profile }: OhMyOpenCodeEditorProps) {
  return (
    <div className="flex-1 min-w-0">
      <p className="text-sm text-gray-400">oh-my-opencode Editor — TODO (profile: {profile.name})</p>
    </div>
  );
}
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -10`
Expected: No errors

- [ ] **Step 5: Manual smoke test**

Run: `npm run tauri dev`
- Navigate to OpenCode platform → Config tab
- Verify: sub-tab bar appears with "OpenCode Config" and "oh-my-opencode" buttons
- Verify: clicking each sub-tab shows the placeholder text and a profile list
- Verify: Claude Code platform → Config tab still works as before (no sub-tabs)

- [ ] **Step 6: Commit**

```bash
git add src/components/config/ConfigPanel.tsx src/components/config/OpenCodeConfigEditor.tsx src/components/config/OhMyOpenCodeEditor.tsx
git commit -m "feat: refactor ConfigPanel with platform-aware dispatch and OpenCode sub-tabs"
```

---

### Task 4: Implement `OpenCodeConfigEditor`

**Files:**
- Modify: `src/components/config/OpenCodeConfigEditor.tsx` (replace placeholder)

This is the largest task. The editor handles:
- Header (profile name, status, Apply/Duplicate/Delete buttons) — same pattern as `ConfigEditor`
- Model Settings form (`model`, `small_model`)
- Providers section with collapsible cards, each containing connection fields + editable models
- JSON editor with bidirectional form ↔ JSON sync

- [ ] **Step 1: Implement the full `OpenCodeConfigEditor`**

Replace the placeholder file entirely with:

```tsx
import { useState, useEffect, useCallback } from "react";
import type { ConfigProfile } from "../../lib/types";

interface OpenCodeConfigEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

interface ModelEntry {
  id: string;
  name: string;
  context: number;
  output: number;
}

interface ProviderEntry {
  id: string;
  name: string;
  npm: string;
  baseUrl: string;
  apiKey: string;
  models: ModelEntry[];
}

interface FormState {
  model: string;
  smallModel: string;
  providers: ProviderEntry[];
}

/** Parse opencode.json content into form state */
function parseContent(content: string): { obj: Record<string, unknown>; form: FormState } {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(content);
  } catch {
    obj = {};
  }
  const model = (obj.model as string) || "";
  const smallModel = (obj.small_model as string) || "";
  const providerObj = (obj.provider as Record<string, Record<string, unknown>>) || {};

  const providers: ProviderEntry[] = Object.entries(providerObj).map(([id, p]) => {
    const options = (p.options as Record<string, string>) || {};
    const modelsObj = (p.models as Record<string, Record<string, unknown>>) || {};
    const models: ModelEntry[] = Object.entries(modelsObj).map(([mid, m]) => {
      const limit = (m.limit as Record<string, number>) || {};
      return {
        id: mid,
        name: (m.name as string) || "",
        context: limit.context || 0,
        output: limit.output || 0,
      };
    });
    return {
      id,
      name: (p.name as string) || "",
      npm: (p.npm as string) || "",
      baseUrl: options.baseURL || "",
      apiKey: options.apiKey || "",
      models,
    };
  });

  return { obj, form: { model, smallModel, providers } };
}

/** Merge form state back into JSON object, preserving non-form fields */
function mergeFormToJson(jsonStr: string, form: FormState): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr);
  } catch {
    obj = {};
  }

  // Top-level model fields
  if (form.model) {
    obj.model = form.model;
  } else {
    delete obj.model;
  }
  if (form.smallModel) {
    obj.small_model = form.smallModel;
  } else {
    delete obj.small_model;
  }

  // Rebuild provider object from form, preserving non-form fields per provider
  const existingProviders = (obj.provider as Record<string, Record<string, unknown>>) || {};
  const newProviders: Record<string, Record<string, unknown>> = {};

  for (const p of form.providers) {
    if (!p.id) continue;
    // Start with existing provider data to preserve non-form fields
    const existing = existingProviders[p.id] || {};
    const existingOptions = (existing.options as Record<string, unknown>) || {};

    const options: Record<string, unknown> = { ...existingOptions };
    if (p.baseUrl) {
      options.baseURL = p.baseUrl;
    } else {
      delete options.baseURL;
    }
    if (p.apiKey) {
      options.apiKey = p.apiKey;
    } else {
      delete options.apiKey;
    }

    const models: Record<string, unknown> = {};
    for (const m of p.models) {
      if (!m.id) continue;
      models[m.id] = {
        name: m.name || m.id,
        limit: { context: m.context || 0, output: m.output || 0 },
      };
    }

    newProviders[p.id] = {
      ...existing,
      name: p.name || p.id,
      npm: p.npm || undefined,
      options,
      models,
    };
    // Clean up undefined npm
    if (!newProviders[p.id].npm) delete newProviders[p.id].npm;
  }

  if (Object.keys(newProviders).length > 0) {
    obj.provider = newProviders;
  } else {
    delete obj.provider;
  }

  return JSON.stringify(obj, null, 2);
}

export function OpenCodeConfigEditor({
  profile,
  onSave,
  onApply,
  onDuplicate,
  onDelete,
  isSaving,
}: OpenCodeConfigEditorProps) {
  const parsed = parseContent(profile.content);

  const [form, setForm] = useState<FormState>(parsed.form);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(parsed.obj, null, 2));
  const [jsonError, setJsonError] = useState("");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(
    () => new Set(parsed.form.providers.map((p) => p.id)),
  );
  const [showApiKeys, setShowApiKeys] = useState<Set<string>>(() => new Set());
  const [addingProvider, setAddingProvider] = useState(false);
  const [newProviderId, setNewProviderId] = useState("");
  const [addingModelFor, setAddingModelFor] = useState<string | null>(null);
  const [newModelId, setNewModelId] = useState("");

  // Reset state when profile changes
  useEffect(() => {
    const p = parseContent(profile.content);
    setForm(p.form);
    setJsonText(JSON.stringify(p.obj, null, 2));
    setJsonError("");
    setShowDuplicateInput(false);
    setExpandedProviders(new Set(p.form.providers.map((pr) => pr.id)));
    setShowApiKeys(new Set());
    setAddingProvider(false);
    setAddingModelFor(null);
  }, [profile.name, profile.content]);

  // Form → JSON sync
  const syncFormToJson = useCallback(
    (newForm: FormState) => {
      const merged = mergeFormToJson(jsonText, newForm);
      setJsonText(merged);
      setJsonError("");
    },
    [jsonText],
  );

  const updateForm = (newForm: FormState) => {
    setForm(newForm);
    syncFormToJson(newForm);
  };

  // JSON → Form sync
  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      JSON.parse(text);
      setJsonError("");
      const p = parseContent(text);
      setForm(p.form);
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  // Provider operations
  const toggleProvider = (id: string) => {
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleApiKey = (id: string) => {
    setShowApiKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addProvider = () => {
    const trimmed = newProviderId.trim();
    if (!trimmed || form.providers.some((p) => p.id === trimmed)) return;
    const newProvider: ProviderEntry = {
      id: trimmed,
      name: "",
      npm: "",
      baseUrl: "",
      apiKey: "",
      models: [],
    };
    const newForm = { ...form, providers: [...form.providers, newProvider] };
    updateForm(newForm);
    setExpandedProviders((prev) => new Set([...prev, trimmed]));
    setAddingProvider(false);
    setNewProviderId("");
  };

  const removeProvider = (id: string) => {
    const newForm = { ...form, providers: form.providers.filter((p) => p.id !== id) };
    updateForm(newForm);
  };

  const updateProvider = (id: string, field: keyof ProviderEntry, value: string) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === id ? { ...p, [field]: value } : p,
      ),
    };
    updateForm(newForm);
  };

  const renameProvider = (oldId: string, newId: string) => {
    const trimmed = newId.trim();
    if (!trimmed || trimmed === oldId) return;
    if (form.providers.some((p) => p.id === trimmed)) return;
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === oldId ? { ...p, id: trimmed } : p,
      ),
    };
    updateForm(newForm);
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      next.delete(oldId);
      next.add(trimmed);
      return next;
    });
  };

  // Model operations
  const addModel = (providerId: string) => {
    const trimmed = newModelId.trim();
    if (!trimmed) return;
    const provider = form.providers.find((p) => p.id === providerId);
    if (!provider || provider.models.some((m) => m.id === trimmed)) return;
    const newModel: ModelEntry = { id: trimmed, name: "", context: 0, output: 0 };
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? { ...p, models: [...p.models, newModel] }
          : p,
      ),
    };
    updateForm(newForm);
    setAddingModelFor(null);
    setNewModelId("");
  };

  const removeModel = (providerId: string, modelId: string) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? { ...p, models: p.models.filter((m) => m.id !== modelId) }
          : p,
      ),
    };
    updateForm(newForm);
  };

  const updateModel = (
    providerId: string,
    modelId: string,
    field: keyof ModelEntry,
    value: string | number,
  ) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              models: p.models.map((m) =>
                m.id === modelId ? { ...m, [field]: value } : m,
              ),
            }
          : p,
      ),
    };
    updateForm(newForm);
  };

  const renameModel = (providerId: string, oldId: string, newId: string) => {
    const trimmed = newId.trim();
    if (!trimmed || trimmed === oldId) return;
    const provider = form.providers.find((p) => p.id === providerId);
    if (!provider || provider.models.some((m) => m.id === trimmed)) return;
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              models: p.models.map((m) =>
                m.id === oldId ? { ...m, id: trimmed } : m,
              ),
            }
          : p,
      ),
    };
    updateForm(newForm);
  };

  const handleSave = () => {
    if (jsonError) return;
    onSave(jsonText);
  };

  const handleDuplicate = () => {
    const trimmed = duplicateName.trim();
    if (!trimmed || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) return;
    onDuplicate(trimmed);
    setShowDuplicateInput(false);
    setDuplicateName("");
  };

  return (
    <div className="flex-1 min-w-0">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div>
          <h3 className="text-base font-semibold">{profile.name}</h3>
          <div className={`text-xs ${profile.is_active ? "text-green-600" : "text-gray-400"}`}>
            {profile.is_active ? "Currently active" : "Not active"}
          </div>
        </div>
        <div className="flex gap-1.5">
          {!profile.is_active && (
            <button onClick={onApply} className="px-3 py-1.5 text-xs bg-green-500 text-white rounded-md hover:bg-green-600">
              Apply
            </button>
          )}
          <button
            onClick={() => { setShowDuplicateInput(true); setDuplicateName(`${profile.name}-copy`); }}
            className="px-3 py-1.5 text-xs border border-gray-200 rounded-md hover:bg-gray-50"
          >
            Duplicate
          </button>
          {!profile.is_active && (
            <button onClick={onDelete} className="px-3 py-1.5 text-xs border border-gray-200 rounded-md text-red-500 hover:bg-red-50">
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Duplicate input */}
      {showDuplicateInput && (
        <div className="mb-3 flex items-center gap-2">
          <input
            autoFocus
            value={duplicateName}
            onChange={(e) => setDuplicateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleDuplicate();
              if (e.key === "Escape") setShowDuplicateInput(false);
            }}
            placeholder="new-profile-name"
            className="px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
          />
          <button onClick={handleDuplicate} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">
            Create Copy
          </button>
          <button onClick={() => setShowDuplicateInput(false)} className="text-xs text-gray-500 hover:text-gray-700">
            Cancel
          </button>
        </div>
      )}

      {/* Model Settings */}
      <div className="mb-3.5">
        <div className="text-sm font-semibold mb-2">Model Settings</div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "120px 1fr" }}>
          <label className="text-xs text-gray-500 self-center">model</label>
          <input
            value={form.model}
            onChange={(e) => updateForm({ ...form, model: e.target.value })}
            placeholder="provider/model-id"
            className="px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
          />
          <label className="text-xs text-gray-500 self-center">small_model</label>
          <input
            value={form.smallModel}
            onChange={(e) => updateForm({ ...form, smallModel: e.target.value })}
            placeholder="(optional)"
            className="px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Providers */}
      <div className="mb-3.5">
        <div className="text-sm font-semibold mb-2">Providers</div>

        {form.providers.map((provider) => {
          const isExpanded = expandedProviders.has(provider.id);
          const isApiKeyVisible = showApiKeys.has(provider.id);

          return (
            <div key={provider.id} className="border border-gray-200 rounded-lg mb-2 overflow-hidden">
              {/* Provider header */}
              <div
                className="flex items-center justify-between px-3 py-2.5 bg-gray-50 cursor-pointer"
                onClick={() => toggleProvider(provider.id)}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400">{isExpanded ? "\u25BC" : "\u25B6"}</span>
                  <input
                    value={provider.id}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => renameProvider(provider.id, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    className="font-semibold text-sm bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 focus:outline-none px-0 py-0 w-24"
                  />
                  {provider.name && (
                    <span className="text-xs text-gray-400">({provider.name})</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                    {provider.models.length} models
                  </span>
                  <button
                    onClick={(e) => { e.stopPropagation(); removeProvider(provider.id); }}
                    className="text-xs text-red-400 hover:text-red-600"
                    title="Remove provider"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Provider body (expanded) */}
              {isExpanded && (
                <div className="px-3 py-3 border-t border-gray-200">
                  {/* Connection fields */}
                  <div className="grid gap-1.5 mb-3" style={{ gridTemplateColumns: "80px 1fr" }}>
                    <label className="text-xs text-gray-500 self-center">name</label>
                    <input
                      value={provider.name}
                      onChange={(e) => updateProvider(provider.id, "name", e.target.value)}
                      className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                      placeholder="Display name"
                    />
                    <label className="text-xs text-gray-500 self-center">npm</label>
                    <input
                      value={provider.npm}
                      onChange={(e) => updateProvider(provider.id, "npm", e.target.value)}
                      className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                      placeholder="@ai-sdk/openai-compatible"
                    />
                    <label className="text-xs text-gray-500 self-center">Base URL</label>
                    <input
                      value={provider.baseUrl}
                      onChange={(e) => updateProvider(provider.id, "baseUrl", e.target.value)}
                      className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                      placeholder="https://api.example.com/v1"
                    />
                    <label className="text-xs text-gray-500 self-center">API Key</label>
                    <div className="flex gap-1 items-center">
                      <input
                        type={isApiKeyVisible ? "text" : "password"}
                        value={provider.apiKey}
                        onChange={(e) => updateProvider(provider.id, "apiKey", e.target.value)}
                        className="flex-1 px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                        placeholder='(optional or {env:VAR_NAME})'
                      />
                      <button
                        onClick={() => toggleApiKey(provider.id)}
                        className="text-xs text-blue-500 hover:text-blue-700 whitespace-nowrap"
                      >
                        {isApiKeyVisible ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  {/* Models */}
                  <div className="text-xs font-medium text-gray-700 mb-1.5">Models</div>

                  {provider.models.map((model) => (
                    <div
                      key={model.id}
                      className="border border-gray-200 rounded-md p-2.5 mb-1.5 bg-white"
                    >
                      <div className="flex justify-between items-center mb-1.5">
                        <input
                          value={model.id}
                          onBlur={(e) => renameModel(provider.id, model.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          className="font-mono text-xs font-medium bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-500 focus:outline-none px-0 py-0"
                        />
                        <button
                          onClick={() => removeModel(provider.id, model.id)}
                          className="text-xs text-red-400 hover:text-red-600"
                        >
                          ✕ Remove
                        </button>
                      </div>
                      <div className="grid gap-1" style={{ gridTemplateColumns: "60px 1fr 60px 1fr" }}>
                        <span className="text-xs text-gray-400">Name</span>
                        <input
                          value={model.name}
                          onChange={(e) => updateModel(provider.id, model.id, "name", e.target.value)}
                          className="px-1.5 py-0.5 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                        />
                        <span className="text-xs text-gray-400">Context</span>
                        <input
                          type="number"
                          value={model.context || ""}
                          onChange={(e) => updateModel(provider.id, model.id, "context", parseInt(e.target.value) || 0)}
                          className="px-1.5 py-0.5 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                        />
                        <span className="text-xs text-gray-400"></span>
                        <span></span>
                        <span className="text-xs text-gray-400">Output</span>
                        <input
                          type="number"
                          value={model.output || ""}
                          onChange={(e) => updateModel(provider.id, model.id, "output", parseInt(e.target.value) || 0)}
                          className="px-1.5 py-0.5 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  ))}

                  {/* Add model */}
                  {addingModelFor === provider.id ? (
                    <div className="flex items-center gap-1.5 mt-1">
                      <input
                        autoFocus
                        value={newModelId}
                        onChange={(e) => setNewModelId(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") addModel(provider.id);
                          if (e.key === "Escape") { setAddingModelFor(null); setNewModelId(""); }
                        }}
                        placeholder="model-id"
                        className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                      />
                      <button onClick={() => addModel(provider.id)} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">Add</button>
                      <button onClick={() => { setAddingModelFor(null); setNewModelId(""); }} className="text-xs text-gray-500">Cancel</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setAddingModelFor(provider.id); setNewModelId(""); }}
                      className="w-full mt-1 py-1.5 border border-dashed border-gray-300 rounded-md text-xs text-gray-400 hover:border-gray-400 hover:text-gray-500"
                    >
                      + Add Model
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Add provider */}
        {addingProvider ? (
          <div className="flex items-center gap-1.5 mt-1">
            <input
              autoFocus
              value={newProviderId}
              onChange={(e) => setNewProviderId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addProvider();
                if (e.key === "Escape") { setAddingProvider(false); setNewProviderId(""); }
              }}
              placeholder="provider-id"
              className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
            <button onClick={addProvider} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">Add</button>
            <button onClick={() => { setAddingProvider(false); setNewProviderId(""); }} className="text-xs text-gray-500">Cancel</button>
          </div>
        ) : (
          <button
            onClick={() => { setAddingProvider(true); setNewProviderId(""); }}
            className="w-full mt-1 py-2 border border-dashed border-gray-300 rounded-lg text-xs text-gray-400 hover:border-gray-400 hover:text-gray-500"
          >
            + Add Provider
          </button>
        )}
      </div>

      {/* JSON Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">opencode.json</div>
          <span className="text-xs text-gray-400">Form changes reflect here</span>
        </div>
        <textarea
          value={jsonText}
          onChange={(e) => handleJsonChange(e.target.value)}
          spellCheck={false}
          className={`w-full min-h-[200px] p-3.5 text-sm font-mono bg-gray-900 text-gray-200 rounded-lg border-2 resize-y focus:outline-none ${
            jsonError ? "border-red-500" : "border-transparent focus:border-blue-500"
          }`}
        />
        {jsonError && <p className="text-xs text-red-500 mt-1">{jsonError}</p>}
      </div>

      {/* Save button */}
      <div className="mt-3.5 flex justify-end">
        <button
          onClick={handleSave}
          disabled={!!jsonError || isSaving}
          className="px-5 py-2 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Manual smoke test**

Run: `npm run tauri dev`
- Navigate to OpenCode → Config → "OpenCode Config" sub-tab
- Verify: profile list loads (default profile created from existing opencode.json)
- Verify: model/small_model fields display current values
- Verify: provider cards render with correct data (newapi, ucloud from the user's config)
- Verify: expanding/collapsing providers works
- Verify: editing a model field updates the JSON editor below
- Verify: editing the JSON editor updates the form fields above
- Verify: Add Provider / Add Model workflows work
- Verify: Remove provider / Remove model works
- Verify: Save Profile writes changes correctly

- [ ] **Step 4: Commit**

```bash
git add src/components/config/OpenCodeConfigEditor.tsx
git commit -m "feat: implement OpenCodeConfigEditor with provider/model management"
```

---

### Task 5: Implement `OhMyOpenCodeEditor`

**Files:**
- Modify: `src/components/config/OhMyOpenCodeEditor.tsx` (replace placeholder)

- [ ] **Step 1: Implement the full `OhMyOpenCodeEditor`**

Replace the placeholder file entirely with:

```tsx
import { useState, useEffect, useCallback } from "react";
import type { ConfigProfile } from "../../lib/types";

interface OhMyOpenCodeEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

interface EntryRow {
  name: string;
  model: string;
}

interface FormState {
  agents: EntryRow[];
  categories: EntryRow[];
}

/** Parse oh-my-opencode.json into form state */
function parseContent(content: string): { obj: Record<string, unknown>; form: FormState } {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(content);
  } catch {
    obj = {};
  }

  const agentsObj = (obj.agents as Record<string, Record<string, string>>) || {};
  const categoriesObj = (obj.categories as Record<string, Record<string, string>>) || {};

  const agents: EntryRow[] = Object.entries(agentsObj).map(([name, v]) => ({
    name,
    model: v.model || "",
  }));

  const categories: EntryRow[] = Object.entries(categoriesObj).map(([name, v]) => ({
    name,
    model: v.model || "",
  }));

  return { obj, form: { agents, categories } };
}

/** Merge form state back into JSON, preserving $schema and other non-form fields */
function mergeFormToJson(jsonStr: string, form: FormState): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr);
  } catch {
    obj = {};
  }

  const agents: Record<string, unknown> = {};
  for (const row of form.agents) {
    if (!row.name.trim()) continue;
    agents[row.name] = { model: row.model };
  }

  const categories: Record<string, unknown> = {};
  for (const row of form.categories) {
    if (!row.name.trim()) continue;
    categories[row.name] = { model: row.model };
  }

  if (Object.keys(agents).length > 0) {
    obj.agents = agents;
  } else {
    delete obj.agents;
  }

  if (Object.keys(categories).length > 0) {
    obj.categories = categories;
  } else {
    delete obj.categories;
  }

  return JSON.stringify(obj, null, 2);
}

/** Reusable section for agents or categories */
function EntrySection({
  title,
  entries,
  nameLabel,
  onUpdate,
  onRename,
  onRemove,
  onAdd,
}: {
  title: string;
  entries: EntryRow[];
  nameLabel: string;
  onUpdate: (index: number, model: string) => void;
  onRename: (index: number, newName: string) => void;
  onRemove: (index: number) => void;
  onAdd: (name: string) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");

  const handleAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed || entries.some((e) => e.name === trimmed)) return;
    onAdd(trimmed);
    setAdding(false);
    setNewName("");
  };

  return (
    <div className="border border-gray-200 rounded-lg mb-3 overflow-hidden">
      <div
        className="flex items-center justify-between px-3 py-2 bg-gray-50 cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">{isExpanded ? "\u25BC" : "\u25B6"}</span>
          <span className="text-sm font-medium">{title}</span>
        </div>
        <span className="text-xs text-gray-400">{entries.length} {title.toLowerCase()}</span>
      </div>

      {isExpanded && (
        <div className="px-3 py-3 border-t border-gray-200">
          {/* Table header */}
          <div
            className="grid gap-1.5 text-xs text-gray-400 mb-1 pb-1 border-b border-gray-100"
            style={{ gridTemplateColumns: "130px 1fr 28px" }}
          >
            <span>{nameLabel}</span>
            <span>Model</span>
            <span></span>
          </div>

          {/* Rows */}
          {entries.map((entry, i) => (
            <div
              key={`${entry.name}-${i}`}
              className="grid gap-1.5 mb-1 items-center"
              style={{ gridTemplateColumns: "130px 1fr 28px" }}
            >
              <input
                defaultValue={entry.name}
                onBlur={(e) => onRename(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                className="px-1.5 py-1 text-xs font-medium border border-gray-300 rounded focus:outline-none focus:border-blue-500 w-full"
              />
              <input
                value={entry.model}
                onChange={(e) => onUpdate(i, e.target.value)}
                className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500 w-full"
              />
              <button
                onClick={() => onRemove(i)}
                className="text-xs text-red-400 hover:text-red-600 text-center"
                title="Remove"
              >
                ✕
              </button>
            </div>
          ))}

          {/* Add button / input */}
          {adding ? (
            <div className="flex items-center gap-1.5 mt-1">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAdd();
                  if (e.key === "Escape") { setAdding(false); setNewName(""); }
                }}
                placeholder={`new-${title.toLowerCase().slice(0, -1)}-name`}
                className="px-1.5 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
              />
              <button onClick={handleAdd} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">Add</button>
              <button onClick={() => { setAdding(false); setNewName(""); }} className="text-xs text-gray-500">Cancel</button>
            </div>
          ) : (
            <button
              onClick={() => { setAdding(true); setNewName(""); }}
              className="w-full mt-1 py-1.5 border border-dashed border-gray-300 rounded-md text-xs text-gray-400 hover:border-gray-400 hover:text-gray-500"
            >
              + Add {title.slice(0, -1)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function OhMyOpenCodeEditor({
  profile,
  onSave,
  onApply,
  onDuplicate,
  onDelete,
  isSaving,
}: OhMyOpenCodeEditorProps) {
  const parsed = parseContent(profile.content);

  const [form, setForm] = useState<FormState>(parsed.form);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(parsed.obj, null, 2));
  const [jsonError, setJsonError] = useState("");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");

  // Reset when profile changes
  useEffect(() => {
    const p = parseContent(profile.content);
    setForm(p.form);
    setJsonText(JSON.stringify(p.obj, null, 2));
    setJsonError("");
    setShowDuplicateInput(false);
  }, [profile.name, profile.content]);

  // Form → JSON sync
  const syncFormToJson = useCallback(
    (newForm: FormState) => {
      const merged = mergeFormToJson(jsonText, newForm);
      setJsonText(merged);
      setJsonError("");
    },
    [jsonText],
  );

  const updateForm = (newForm: FormState) => {
    setForm(newForm);
    syncFormToJson(newForm);
  };

  // JSON → Form sync
  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      JSON.parse(text);
      setJsonError("");
      const p = parseContent(text);
      setForm(p.form);
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  // Agent operations
  const updateAgentModel = (index: number, model: string) => {
    const agents = [...form.agents];
    agents[index] = { ...agents[index], model };
    updateForm({ ...form, agents });
  };

  const renameAgent = (index: number, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === form.agents[index].name) return;
    if (form.agents.some((a, i) => i !== index && a.name === trimmed)) return;
    const agents = [...form.agents];
    agents[index] = { ...agents[index], name: trimmed };
    updateForm({ ...form, agents });
  };

  const removeAgent = (index: number) => {
    const agents = form.agents.filter((_, i) => i !== index);
    updateForm({ ...form, agents });
  };

  const addAgent = (name: string) => {
    updateForm({ ...form, agents: [...form.agents, { name, model: "" }] });
  };

  // Category operations
  const updateCategoryModel = (index: number, model: string) => {
    const categories = [...form.categories];
    categories[index] = { ...categories[index], model };
    updateForm({ ...form, categories });
  };

  const renameCategory = (index: number, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === form.categories[index].name) return;
    if (form.categories.some((c, i) => i !== index && c.name === trimmed)) return;
    const categories = [...form.categories];
    categories[index] = { ...categories[index], name: trimmed };
    updateForm({ ...form, categories });
  };

  const removeCategory = (index: number) => {
    const categories = form.categories.filter((_, i) => i !== index);
    updateForm({ ...form, categories });
  };

  const addCategory = (name: string) => {
    updateForm({ ...form, categories: [...form.categories, { name, model: "" }] });
  };

  const handleSave = () => {
    if (jsonError) return;
    onSave(jsonText);
  };

  const handleDuplicate = () => {
    const trimmed = duplicateName.trim();
    if (!trimmed || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) return;
    onDuplicate(trimmed);
    setShowDuplicateInput(false);
    setDuplicateName("");
  };

  return (
    <div className="flex-1 min-w-0">
      {/* Header */}
      <div className="flex items-center justify-between mb-3.5">
        <div>
          <h3 className="text-base font-semibold">{profile.name}</h3>
          <div className={`text-xs ${profile.is_active ? "text-green-600" : "text-gray-400"}`}>
            {profile.is_active ? "Currently active" : "Not active"}
          </div>
        </div>
        <div className="flex gap-1.5">
          {!profile.is_active && (
            <button onClick={onApply} className="px-3 py-1.5 text-xs bg-green-500 text-white rounded-md hover:bg-green-600">
              Apply
            </button>
          )}
          <button
            onClick={() => { setShowDuplicateInput(true); setDuplicateName(`${profile.name}-copy`); }}
            className="px-3 py-1.5 text-xs border border-gray-200 rounded-md hover:bg-gray-50"
          >
            Duplicate
          </button>
          {!profile.is_active && (
            <button onClick={onDelete} className="px-3 py-1.5 text-xs border border-gray-200 rounded-md text-red-500 hover:bg-red-50">
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Duplicate input */}
      {showDuplicateInput && (
        <div className="mb-3 flex items-center gap-2">
          <input
            autoFocus
            value={duplicateName}
            onChange={(e) => setDuplicateName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleDuplicate();
              if (e.key === "Escape") setShowDuplicateInput(false);
            }}
            placeholder="new-profile-name"
            className="px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
          />
          <button onClick={handleDuplicate} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">
            Create Copy
          </button>
          <button onClick={() => setShowDuplicateInput(false)} className="text-xs text-gray-500 hover:text-gray-700">
            Cancel
          </button>
        </div>
      )}

      {/* Agents section */}
      <EntrySection
        title="Agents"
        entries={form.agents}
        nameLabel="Agent Name"
        onUpdate={updateAgentModel}
        onRename={renameAgent}
        onRemove={removeAgent}
        onAdd={addAgent}
      />

      {/* Categories section */}
      <EntrySection
        title="Categories"
        entries={form.categories}
        nameLabel="Category Name"
        onUpdate={updateCategoryModel}
        onRename={renameCategory}
        onRemove={removeCategory}
        onAdd={addCategory}
      />

      {/* JSON Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">oh-my-opencode.json</div>
          <span className="text-xs text-gray-400">Form changes reflect here</span>
        </div>
        <textarea
          value={jsonText}
          onChange={(e) => handleJsonChange(e.target.value)}
          spellCheck={false}
          className={`w-full min-h-[200px] p-3.5 text-sm font-mono bg-gray-900 text-gray-200 rounded-lg border-2 resize-y focus:outline-none ${
            jsonError ? "border-red-500" : "border-transparent focus:border-blue-500"
          }`}
        />
        {jsonError && <p className="text-xs text-red-500 mt-1">{jsonError}</p>}
      </div>

      {/* Save button */}
      <div className="mt-3.5 flex justify-end">
        <button
          onClick={handleSave}
          disabled={!!jsonError || isSaving}
          className="px-5 py-2 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSaving ? "Saving..." : "Save Profile"}
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | tail -5`
Expected: No errors

- [ ] **Step 3: Manual smoke test**

Run: `npm run tauri dev`
- Navigate to OpenCode → Config → "oh-my-opencode" sub-tab
- Verify: profile list loads (default profile from existing oh-my-opencode.json)
- Verify: Agents section shows all 9 agents with correct model values
- Verify: Categories section shows all 8 categories with correct model values
- Verify: editing a model field updates JSON below
- Verify: editing JSON updates form above
- Verify: Add Agent / Add Category works
- Verify: Remove agent / Remove category works
- Verify: Renaming an agent key (on blur) works
- Verify: Save writes changes to profile and live file if active

- [ ] **Step 4: Commit**

```bash
git add src/components/config/OhMyOpenCodeEditor.tsx
git commit -m "feat: implement OhMyOpenCodeEditor with dynamic agents/categories management"
```

---

### Task 6: End-to-end verification and CLAUDE.md update

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Full end-to-end test**

Run: `npm run tauri dev`

Test all scenarios:
1. **Claude Code** → Config tab → verify existing behavior unchanged (no sub-tabs, ConfigEditor works)
2. **OpenCode** → Config tab → "OpenCode Config" sub-tab:
   - Init creates default profile from existing `~/.config/opencode/opencode.json`
   - Create new profile → edit model → Save → verify file written
   - Switch profile (Apply) → verify `opencode.json` updated
   - Duplicate / Delete profile works
3. **OpenCode** → Config tab → "oh-my-opencode" sub-tab:
   - Init creates default profile from existing `~/.config/opencode/oh-my-opencode.json`
   - Edit agents → Save → verify file written
   - Apply profile → verify `oh-my-opencode.json` updated
4. **Cross-tab independence**: changing profile in one sub-tab doesn't affect the other
5. **Sub-tab state persistence**: switch away from Config tab and back, sub-tab selection preserved

- [ ] **Step 2: Update CLAUDE.md**

Add the v0.5.1 entry to the development progress section. Add after the v0.5.0 section:

```markdown
### v0.5.1 OpenCode 配置管理 — 已完成 (2026-04-09)

| 功能 | 说明 |
|------|------|
| OpenCode Config Sub-tabs | Config Tab 内双 sub-tab：OpenCode Config / oh-my-opencode |
| opencode.json Profile 管理 | model/small_model 表单 + 动态 Provider 卡片（可折叠，含 name/npm/baseURL/apiKey + 可增删改 Models）+ JSON 编辑器 |
| oh-my-opencode.json Profile 管理 | 动态 Agents + Categories 列表（key 可增删改）+ JSON 编辑器 |
| 后端 config_type 扩展 | `opencode_oh_my` 虚拟 config_type，复用 opencode 平台的 user_config_dir |
| Form ↔ JSON 双向同步 | 两个编辑器均支持表单和 JSON 编辑器双向同步 |
```

Also update the "待实现功能" section to mark "OpenCode 配置 profile 支持" as done:
- Change `- OpenCode 配置 profile 支持（`opencode.json`）` to `- ~~OpenCode 配置 profile 支持~~ ✅ 已在 v0.5.1 实现`

Update the ConfigPanel description in the frontend file table:
- `components/config/ConfigPanel.tsx` → "Config Tab 主组件，根据 platformId 分发：Claude Code 直接渲染 ConfigEditor；OpenCode 渲染 sub-tab + OpenCodeConfigEditor/OhMyOpenCodeEditor"

Add new files to the frontend file table:
```
| `components/config/OpenCodeConfigEditor.tsx` | OpenCode opencode.json 编辑器（model 表单 + 动态 Provider 卡片 + JSON） |
| `components/config/OhMyOpenCodeEditor.tsx` | oh-my-opencode.json 编辑器（动态 Agents/Categories + JSON） |
```

Update the config_profile.rs description:
- Add `opencode_oh_my` to the config_type mapping description

- [ ] **Step 3: Commit all**

```bash
git add CLAUDE.md
git commit -m "docs: update CLAUDE.md with v0.5.1 OpenCode config management"
```
