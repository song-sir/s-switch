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

function parseContent(content: string): { obj: Record<string, unknown>; form: FormState; valid: boolean } {
  try {
    const obj = JSON.parse(content) as Record<string, unknown>;
    const model = typeof obj.model === "string" ? obj.model : "";
    const smallModel = typeof obj.small_model === "string" ? obj.small_model : "";
    const providerMap = (obj.provider || {}) as Record<string, unknown>;
    const providers: ProviderEntry[] = Object.entries(providerMap).map(([id, val]) => {
      const p = (val || {}) as Record<string, unknown>;
      const options = (p.options || {}) as Record<string, unknown>;
      const modelsMap = (p.models || {}) as Record<string, unknown>;
      const models: ModelEntry[] = Object.entries(modelsMap).map(([mid, mval]) => {
        const m = (mval || {}) as Record<string, unknown>;
        const limit = (m.limit || {}) as Record<string, unknown>;
        return {
          id: mid,
          name: typeof m.name === "string" ? m.name : "",
          context: typeof limit.context === "number" ? limit.context : 0,
          output: typeof limit.output === "number" ? limit.output : 0,
        };
      });
      return {
        id,
        name: typeof p.name === "string" ? p.name : "",
        npm: typeof p.npm === "string" ? p.npm : "",
        baseUrl: typeof options.baseURL === "string" ? options.baseURL : "",
        apiKey: typeof options.apiKey === "string" ? options.apiKey : "",
        models,
      };
    });
    return { obj, form: { model, smallModel, providers }, valid: true };
  } catch {
    return {
      obj: {},
      form: { model: "", smallModel: "", providers: [] },
      valid: false,
    };
  }
}

function mergeFormToJson(jsonStr: string, form: FormState): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    obj = {};
  }

  // model / small_model at top level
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

  // providers
  const existingProviders = (obj.provider || {}) as Record<string, unknown>;
  const newProvider: Record<string, unknown> = {};
  for (const p of form.providers) {
    // Start from existing data to preserve non-form fields
    const existing = (existingProviders[p.id] || {}) as Record<string, unknown>;
    const existingOptions = (existing.options || {}) as Record<string, unknown>;
    const existingModels = (existing.models || {}) as Record<string, unknown>;

    // Build options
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

    // Build models
    const models: Record<string, unknown> = {};
    for (const m of p.models) {
      const existingModel = (existingModels[m.id] || {}) as Record<string, unknown>;
      const limit: Record<string, unknown> = {};
      if (m.context) limit.context = m.context;
      if (m.output) limit.output = m.output;
      models[m.id] = {
        ...existingModel,
        name: m.name || undefined,
        limit: Object.keys(limit).length > 0 ? limit : undefined,
      };
      // Clean undefined
      if (!models[m.id] || !(models[m.id] as Record<string, unknown>).name) {
        delete (models[m.id] as Record<string, unknown>).name;
      }
      if (!models[m.id] || !(models[m.id] as Record<string, unknown>).limit) {
        delete (models[m.id] as Record<string, unknown>).limit;
      }
    }

    const entry: Record<string, unknown> = { ...existing };
    if (p.name) {
      entry.name = p.name;
    } else {
      delete entry.name;
    }
    if (p.npm) {
      entry.npm = p.npm;
    } else {
      delete entry.npm;
    }
    if (Object.keys(options).length > 0) {
      entry.options = options;
    } else {
      delete entry.options;
    }
    if (Object.keys(models).length > 0) {
      entry.models = models;
    } else {
      delete entry.models;
    }
    newProvider[p.id] = entry;
  }

  if (Object.keys(newProvider).length > 0) {
    obj.provider = newProvider;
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
  const [jsonText, setJsonText] = useState(() =>
    parsed.valid ? JSON.stringify(parsed.obj, null, 2) : profile.content,
  );
  const [jsonError, setJsonError] = useState(parsed.valid ? "" : "Invalid JSON");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(
    () => new Set(parsed.form.providers.map((p) => p.id)),
  );
  const [showApiKeys, setShowApiKeys] = useState<Set<string>>(new Set());
  const [addingProvider, setAddingProvider] = useState(false);
  const [newProviderId, setNewProviderId] = useState("");
  const [addingModelFor, setAddingModelFor] = useState<string | null>(null);
  const [newModelId, setNewModelId] = useState("");

  // Reset on profile change
  useEffect(() => {
    const p = parseContent(profile.content);
    setForm(p.form);
    setJsonText(p.valid ? JSON.stringify(p.obj, null, 2) : profile.content);
    setJsonError(p.valid ? "" : "Invalid JSON");
    setShowDuplicateInput(false);
    setDuplicateName("");
    setExpandedProviders(new Set(p.form.providers.map((pr) => pr.id)));
    setShowApiKeys(new Set());
    setAddingProvider(false);
    setNewProviderId("");
    setAddingModelFor(null);
    setNewModelId("");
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
      const { form: newForm } = parseContent(text);
      setForm(newForm);
      setJsonError("");
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  // Provider operations
  const addProvider = () => {
    const id = newProviderId.trim();
    if (!id) return;
    const newEntry: ProviderEntry = { id, name: "", npm: "", baseUrl: "", apiKey: "", models: [] };
    const newForm = { ...form, providers: [...form.providers, newEntry] };
    setExpandedProviders((prev) => new Set([...prev, id]));
    setAddingProvider(false);
    setNewProviderId("");
    updateForm(newForm);
  };

  const removeProvider = (id: string) => {
    const newForm = { ...form, providers: form.providers.filter((p) => p.id !== id) };
    updateForm(newForm);
  };

  const updateProvider = (id: string, field: keyof Omit<ProviderEntry, "id" | "models">, value: string) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
    };
    updateForm(newForm);
  };

  const renameProvider = (oldId: string, newId: string) => {
    const trimmed = newId.trim();
    if (!trimmed || trimmed === oldId) return;
    const newForm = {
      ...form,
      providers: form.providers.map((p) => (p.id === oldId ? { ...p, id: trimmed } : p)),
    };
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      next.delete(oldId);
      next.add(trimmed);
      return next;
    });
    updateForm(newForm);
  };

  // Model operations
  const addModel = (providerId: string) => {
    const id = newModelId.trim();
    if (!id) return;
    const newEntry: ModelEntry = { id, name: "", context: 0, output: 0 };
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId ? { ...p, models: [...p.models, newEntry] } : p,
      ),
    };
    setAddingModelFor(null);
    setNewModelId("");
    updateForm(newForm);
  };

  const removeModel = (providerId: string, modelId: string) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId ? { ...p, models: p.models.filter((m) => m.id !== modelId) } : p,
      ),
    };
    updateForm(newForm);
  };

  const updateModel = (
    providerId: string,
    modelId: string,
    field: keyof Omit<ModelEntry, "id">,
    value: string | number,
  ) => {
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              models: p.models.map((m) => (m.id === modelId ? { ...m, [field]: value } : m)),
            }
          : p,
      ),
    };
    updateForm(newForm);
  };

  const renameModel = (providerId: string, oldId: string, newId: string) => {
    const trimmed = newId.trim();
    if (!trimmed || trimmed === oldId) return;
    const newForm = {
      ...form,
      providers: form.providers.map((p) =>
        p.id === providerId
          ? {
              ...p,
              models: p.models.map((m) => (m.id === oldId ? { ...m, id: trimmed } : m)),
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

  const toggleProvider = (id: string) => {
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleApiKey = (id: string) => {
    setShowApiKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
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
            <button
              onClick={onApply}
              className="px-3 py-1.5 text-xs bg-green-500 text-white rounded-md hover:bg-green-600"
            >
              Apply
            </button>
          )}
          <button
            onClick={() => {
              setShowDuplicateInput(true);
              setDuplicateName(`${profile.name}-copy`);
            }}
            className="px-3 py-1.5 text-xs border border-gray-200 rounded-md hover:bg-gray-50"
          >
            Duplicate
          </button>
          {!profile.is_active && (
            <button
              onClick={onDelete}
              className="px-3 py-1.5 text-xs border border-gray-200 rounded-md text-red-500 hover:bg-red-50"
            >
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
          <button
            onClick={handleDuplicate}
            className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Create Copy
          </button>
          <button
            onClick={() => setShowDuplicateInput(false)}
            className="text-xs text-gray-500 hover:text-gray-700"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Model Settings */}
      <div className="mb-3.5 border border-gray-200 rounded-lg p-3">
        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2.5">
          Model Settings
        </div>
        <div className="flex flex-col gap-2">
          {(
            [
              { key: "model", label: "Model" },
              { key: "smallModel", label: "Small Model" },
            ] as Array<{ key: keyof Pick<FormState, "model" | "smallModel">; label: string }>
          ).map(({ key, label }) => (
            <div key={key} className="grid items-center gap-2" style={{ gridTemplateColumns: "120px 1fr" }}>
              <label className="text-xs text-gray-500 text-right">{label}</label>
              <input
                type="text"
                value={form[key]}
                onChange={(e) => {
                  const newForm = { ...form, [key]: e.target.value };
                  updateForm(newForm);
                }}
                placeholder={`e.g. provider/model-name`}
                className="px-2 py-1.5 text-sm border border-gray-200 rounded focus:outline-none focus:border-blue-500"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Providers Section */}
      <div className="mb-3.5">
        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
          Providers
        </div>
        <div className="flex flex-col gap-2">
          {form.providers.map((provider) => {
            const isExpanded = expandedProviders.has(provider.id);
            const showKey = showApiKeys.has(provider.id);
            return (
              <div key={provider.id} className="border border-gray-200 rounded-lg">
                {/* Provider header */}
                <div className="flex items-center gap-2 px-3 py-2">
                  <button
                    onClick={() => toggleProvider(provider.id)}
                    className="text-gray-400 hover:text-gray-600 flex-shrink-0"
                    aria-label={isExpanded ? "Collapse" : "Expand"}
                  >
                    <svg
                      className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-90" : ""}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <input
                    type="text"
                    defaultValue={provider.id}
                    onBlur={(e) => renameProvider(provider.id, e.target.value)}
                    className="text-sm font-medium bg-transparent border-none outline-none focus:bg-gray-50 focus:px-1 rounded w-32 min-w-0"
                    title="Provider ID (rename on blur)"
                  />
                  {provider.name && (
                    <span className="text-xs text-gray-400 truncate">{provider.name}</span>
                  )}
                  <span className="ml-auto text-xs bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full flex-shrink-0">
                    {provider.models.length} model{provider.models.length !== 1 ? "s" : ""}
                  </span>
                  <button
                    onClick={() => removeProvider(provider.id)}
                    className="text-gray-300 hover:text-red-500 flex-shrink-0 text-base leading-none"
                    title="Remove provider"
                  >
                    ✕
                  </button>
                </div>

                {/* Provider body */}
                {isExpanded && (
                  <div className="border-t border-gray-100 px-3 py-2.5">
                    {/* Connection fields */}
                    <div className="flex flex-col gap-2 mb-3">
                      {(
                        [
                          { field: "name", label: "Name", type: "text", placeholder: "e.g. NewAPI" },
                          { field: "npm", label: "npm", type: "text", placeholder: "e.g. @ai-sdk/openai-compatible" },
                          { field: "baseUrl", label: "Base URL", type: "text", placeholder: "https://api.example.com/v1" },
                        ] as Array<{
                          field: keyof Omit<ProviderEntry, "id" | "models">;
                          label: string;
                          type: string;
                          placeholder: string;
                        }>
                      ).map(({ field, label, type, placeholder }) => (
                        <div
                          key={field}
                          className="grid items-center gap-2"
                          style={{ gridTemplateColumns: "80px 1fr" }}
                        >
                          <label className="text-xs text-gray-400 text-right">{label}</label>
                          <input
                            type={type}
                            value={provider[field]}
                            onChange={(e) => updateProvider(provider.id, field, e.target.value)}
                            placeholder={placeholder}
                            className="px-2 py-1 text-xs border border-gray-200 rounded focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      ))}
                      {/* API Key with show/hide */}
                      <div
                        className="grid items-center gap-2"
                        style={{ gridTemplateColumns: "80px 1fr" }}
                      >
                        <label className="text-xs text-gray-400 text-right">API Key</label>
                        <div className="flex gap-1">
                          <input
                            type={showKey ? "text" : "password"}
                            value={provider.apiKey}
                            onChange={(e) => updateProvider(provider.id, "apiKey", e.target.value)}
                            placeholder="sk-..."
                            className="flex-1 min-w-0 px-2 py-1 text-xs border border-gray-200 rounded focus:outline-none focus:border-blue-500"
                          />
                          <button
                            onClick={() => toggleApiKey(provider.id)}
                            className="text-xs px-1.5 py-1 border border-gray-200 rounded hover:bg-gray-50 text-gray-500 flex-shrink-0"
                            title={showKey ? "Hide" : "Show"}
                          >
                            {showKey ? "Hide" : "Show"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Models list */}
                    <div className="text-xs font-medium text-gray-500 mb-1.5">Models</div>
                    <div className="flex flex-col gap-1.5">
                      {provider.models.map((model) => (
                        <div key={model.id} className="bg-gray-50 rounded-md p-2">
                          <div className="flex items-center gap-1 mb-1.5">
                            <input
                              type="text"
                              defaultValue={model.id}
                              onBlur={(e) => renameModel(provider.id, model.id, e.target.value)}
                              className="text-xs font-mono font-medium bg-transparent border-none outline-none focus:bg-white focus:border focus:border-gray-200 focus:px-1 rounded flex-1 min-w-0"
                              title="Model ID (rename on blur)"
                            />
                            <button
                              onClick={() => removeModel(provider.id, model.id)}
                              className="text-gray-300 hover:text-red-500 text-sm leading-none flex-shrink-0"
                              title="Remove model"
                            >
                              ✕
                            </button>
                          </div>
                          <div
                            className="grid items-center gap-x-2 gap-y-1 text-xs"
                            style={{ gridTemplateColumns: "60px 1fr 60px 1fr" }}
                          >
                            <label className="text-gray-400 text-right">Name</label>
                            <input
                              type="text"
                              value={model.name}
                              onChange={(e) => updateModel(provider.id, model.id, "name", e.target.value)}
                              placeholder="Display name"
                              className="col-span-3 px-1.5 py-0.5 border border-gray-200 rounded focus:outline-none focus:border-blue-500"
                            />
                            <label className="text-gray-400 text-right">Context</label>
                            <input
                              type="number"
                              value={model.context || ""}
                              onChange={(e) =>
                                updateModel(provider.id, model.id, "context", parseInt(e.target.value) || 0)
                              }
                              placeholder="0"
                              className="px-1.5 py-0.5 border border-gray-200 rounded focus:outline-none focus:border-blue-500"
                            />
                            <label className="text-gray-400 text-right">Output</label>
                            <input
                              type="number"
                              value={model.output || ""}
                              onChange={(e) =>
                                updateModel(provider.id, model.id, "output", parseInt(e.target.value) || 0)
                              }
                              placeholder="0"
                              className="px-1.5 py-0.5 border border-gray-200 rounded focus:outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Add Model */}
                    {addingModelFor === provider.id ? (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          autoFocus
                          type="text"
                          value={newModelId}
                          onChange={(e) => setNewModelId(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") addModel(provider.id);
                            if (e.key === "Escape") {
                              setAddingModelFor(null);
                              setNewModelId("");
                            }
                          }}
                          placeholder="model-id"
                          className="flex-1 min-w-0 px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                        />
                        <button
                          onClick={() => addModel(provider.id)}
                          className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
                        >
                          Add
                        </button>
                        <button
                          onClick={() => {
                            setAddingModelFor(null);
                            setNewModelId("");
                          }}
                          className="text-xs text-gray-400 hover:text-gray-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setAddingModelFor(provider.id);
                          setNewModelId("");
                        }}
                        className="mt-1.5 w-full text-xs text-gray-400 hover:text-gray-600 border border-dashed border-gray-200 rounded py-1 hover:border-gray-300"
                      >
                        + Add Model
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add Provider */}
        {addingProvider ? (
          <div className="mt-2 flex items-center gap-1.5">
            <input
              autoFocus
              type="text"
              value={newProviderId}
              onChange={(e) => setNewProviderId(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addProvider();
                if (e.key === "Escape") {
                  setAddingProvider(false);
                  setNewProviderId("");
                }
              }}
              placeholder="provider-id"
              className="flex-1 min-w-0 px-2 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:border-blue-500"
            />
            <button
              onClick={addProvider}
              className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Add
            </button>
            <button
              onClick={() => {
                setAddingProvider(false);
                setNewProviderId("");
              }}
              className="text-xs text-gray-500 hover:text-gray-700"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setAddingProvider(true);
              setNewProviderId("");
            }}
            className="mt-2 w-full text-xs text-gray-400 hover:text-gray-600 border border-dashed border-gray-200 rounded-lg py-2 hover:border-gray-300"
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
