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

function parseContent(content: string): { obj: Record<string, unknown>; form: FormState; valid: boolean } {
  try {
    const obj = JSON.parse(content) as Record<string, unknown>;
    const agentsObj = (obj.agents || {}) as Record<string, { model?: string }>;
    const categoriesObj = (obj.categories || {}) as Record<string, { model?: string }>;
    return {
      obj,
      form: {
        agents: Object.entries(agentsObj).map(([name, v]) => ({ name, model: v?.model ?? "" })),
        categories: Object.entries(categoriesObj).map(([name, v]) => ({ name, model: v?.model ?? "" })),
      },
      valid: true,
    };
  } catch {
    return { obj: {}, form: { agents: [], categories: [] }, valid: false };
  }
}

function mergeFormToJson(jsonStr: string, form: FormState): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr) as Record<string, unknown>;
  } catch {
    obj = {};
  }

  // Rebuild agents
  const agents: Record<string, { model: string }> = {};
  for (const row of form.agents) {
    if (row.name.trim()) {
      agents[row.name.trim()] = { model: row.model };
    }
  }

  // Rebuild categories
  const categories: Record<string, { model: string }> = {};
  for (const row of form.categories) {
    if (row.name.trim()) {
      categories[row.name.trim()] = { model: row.model };
    }
  }

  obj.agents = agents;
  obj.categories = categories;

  return JSON.stringify(obj, null, 2);
}

// ────────────────────────────────────────────────────────────────────────────
// EntrySection — reusable collapsible table for agents / categories
// ────────────────────────────────────────────────────────────────────────────

interface EntrySectionProps {
  title: string;
  entries: EntryRow[];
  nameLabel: string;
  singular: string;
  onUpdate: (index: number, model: string) => void;
  onRename: (index: number, newName: string) => void;
  onRemove: (index: number) => void;
  onAdd: (name: string) => void;
}

function EntrySection({
  title,
  entries,
  nameLabel,
  singular,
  onUpdate,
  onRename,
  onRemove,
  onAdd,
}: EntrySectionProps) {
  const [open, setOpen] = useState(true);
  const [addingName, setAddingName] = useState("");
  const [showAddInput, setShowAddInput] = useState(false);

  const handleAdd = () => {
    const trimmed = addingName.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setAddingName("");
    setShowAddInput(false);
  };

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      {/* Header */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 bg-gray-50 hover:bg-gray-100 text-left"
      >
        <svg
          className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
        <span className="text-sm font-medium">{title}</span>
        <span className="ml-1 text-xs text-gray-400 bg-gray-200 rounded-full px-1.5 py-0.5 leading-none">
          {entries.length}
        </span>
      </button>

      {open && (
        <div className="px-3 pt-2 pb-3">
          {/* Table header */}
          {entries.length > 0 && (
            <div
              className="grid gap-1.5 mb-1"
              style={{ gridTemplateColumns: "130px 1fr 28px" }}
            >
              <span className="text-xs text-gray-400">{nameLabel}</span>
              <span className="text-xs text-gray-400">Model</span>
              <span />
            </div>
          )}

          {/* Rows */}
          {entries.map((row, i) => (
            <div
              key={i}
              className="grid gap-1.5 mb-1.5 items-center"
              style={{ gridTemplateColumns: "130px 1fr 28px" }}
            >
              <input
                type="text"
                defaultValue={row.name}
                onBlur={(e) => {
                  const newName = e.target.value.trim();
                  if (newName && newName !== row.name) {
                    onRename(i, newName);
                  }
                }}
                className="px-2 py-1 text-xs border border-gray-200 rounded focus:outline-none focus:border-blue-400"
              />
              <input
                type="text"
                value={row.model}
                onChange={(e) => onUpdate(i, e.target.value)}
                placeholder="provider/model-name"
                className="px-2 py-1 text-xs border border-gray-200 rounded focus:outline-none focus:border-blue-400"
              />
              <button
                type="button"
                onClick={() => onRemove(i)}
                className="flex items-center justify-center w-7 h-7 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded"
              >
                ✕
              </button>
            </div>
          ))}

          {/* Add row */}
          {showAddInput ? (
            <div className="flex items-center gap-1.5 mt-1">
              <input
                autoFocus
                type="text"
                value={addingName}
                onChange={(e) => setAddingName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAdd();
                  if (e.key === "Escape") {
                    setShowAddInput(false);
                    setAddingName("");
                  }
                }}
                placeholder={nameLabel}
                className="px-2 py-1 text-xs border border-gray-300 rounded focus:outline-none focus:border-blue-500"
                style={{ width: 130 }}
              />
              <button
                type="button"
                onClick={handleAdd}
                className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => { setShowAddInput(false); setAddingName(""); }}
                className="text-xs text-gray-500 hover:text-gray-700"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddInput(true)}
              className="mt-1 w-full py-1 text-xs text-gray-400 border border-dashed border-gray-200 rounded hover:border-gray-300 hover:text-gray-600"
            >
              + Add {singular}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
// Main Editor
// ────────────────────────────────────────────────────────────────────────────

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
  const [jsonText, setJsonText] = useState(() =>
    parsed.valid ? JSON.stringify(parsed.obj, null, 2) : profile.content,
  );
  const [jsonError, setJsonError] = useState(parsed.valid ? "" : "Invalid JSON");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");

  // Reset on profile change
  useEffect(() => {
    const p = parseContent(profile.content);
    setForm(p.form);
    setJsonText(p.valid ? JSON.stringify(p.obj, null, 2) : profile.content);
    setJsonError(p.valid ? "" : "Invalid JSON");
    setShowDuplicateInput(false);
    setDuplicateName("");
  }, [profile.name, profile.content]);

  // Form → JSON
  const updateForm = useCallback(
    (newForm: FormState) => {
      setForm(newForm);
      const merged = mergeFormToJson(jsonText, newForm);
      setJsonText(merged);
      setJsonError("");
    },
    [jsonText],
  );

  // JSON → Form
  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const p = parseContent(text);
      setForm(p.form);
      setJsonError("");
    } catch {
      setJsonError("Invalid JSON");
    }
  };

  // Agent operations
  const updateAgentModel = (index: number, model: string) => {
    const next = form.agents.map((r, i) => (i === index ? { ...r, model } : r));
    updateForm({ ...form, agents: next });
  };

  const renameAgent = (index: number, newName: string) => {
    if (form.agents.some((r, i) => i !== index && r.name === newName)) return;
    const next = form.agents.map((r, i) => (i === index ? { ...r, name: newName } : r));
    updateForm({ ...form, agents: next });
  };

  const removeAgent = (index: number) => {
    const next = form.agents.filter((_, i) => i !== index);
    updateForm({ ...form, agents: next });
  };

  const addAgent = (name: string) => {
    if (form.agents.some((r) => r.name === name)) return;
    updateForm({ ...form, agents: [...form.agents, { name, model: "" }] });
  };

  // Category operations
  const updateCategoryModel = (index: number, model: string) => {
    const next = form.categories.map((r, i) => (i === index ? { ...r, model } : r));
    updateForm({ ...form, categories: next });
  };

  const renameCategory = (index: number, newName: string) => {
    if (form.categories.some((r, i) => i !== index && r.name === newName)) return;
    const next = form.categories.map((r, i) => (i === index ? { ...r, name: newName } : r));
    updateForm({ ...form, categories: next });
  };

  const removeCategory = (index: number) => {
    const next = form.categories.filter((_, i) => i !== index);
    updateForm({ ...form, categories: next });
  };

  const addCategory = (name: string) => {
    if (form.categories.some((r) => r.name === name)) return;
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
            <button
              onClick={onApply}
              className="px-3 py-1.5 text-xs bg-green-500 text-white rounded-md hover:bg-green-600"
            >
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
          <button onClick={handleDuplicate} className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600">
            Create Copy
          </button>
          <button onClick={() => setShowDuplicateInput(false)} className="text-xs text-gray-500 hover:text-gray-700">
            Cancel
          </button>
        </div>
      )}

      {/* Agents */}
      <div className="mb-3.5">
        <EntrySection
          title="Agents"
          entries={form.agents}
          nameLabel="Agent Name"
          singular="agent"
          onUpdate={updateAgentModel}
          onRename={renameAgent}
          onRemove={removeAgent}
          onAdd={addAgent}
        />
      </div>

      {/* Categories */}
      <div className="mb-3.5">
        <EntrySection
          title="Categories"
          entries={form.categories}
          nameLabel="Category Name"
          singular="category"
          onUpdate={updateCategoryModel}
          onRename={renameCategory}
          onRemove={removeCategory}
          onAdd={addCategory}
        />
      </div>

      {/* JSON Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">oh-my-openagent.json</div>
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
