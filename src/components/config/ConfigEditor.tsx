import { useState, useEffect, useCallback } from "react";
import { ModelForm } from "./ModelForm";
import { ApiForm } from "./ApiForm";
import type { ConfigProfile } from "../../lib/types";

interface ConfigEditorProps {
  profile: ConfigProfile;
  onSave: (content: string) => void;
  onApply: () => void;
  onDuplicate: (newName: string) => void;
  onDelete: () => void;
  isSaving: boolean;
}

const MODEL_KEYS = [
  "ANTHROPIC_MODEL",
  "ANTHROPIC_SMALL_FAST_MODEL",
  "ANTHROPIC_REASONING_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
];
const API_KEY_FIELDS = ["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY"];
const FORM_KEYS = [...MODEL_KEYS, ...API_KEY_FIELDS, "ANTHROPIC_BASE_URL"];

/** Parse JSON string, extract form fields from env.* */
function parseContent(content: string) {
  try {
    const obj = JSON.parse(content);
    const env = obj.env || {};
    const modelValues: Record<string, string> = {};
    for (const key of MODEL_KEYS) {
      if (env[key]) modelValues[key] = env[key];
    }
    // Detect which API key field is used
    const apiKeyField = env.ANTHROPIC_API_KEY !== undefined
      ? "ANTHROPIC_API_KEY"
      : "ANTHROPIC_AUTH_TOKEN";
    const apiKeyValue = env[apiKeyField] || "";
    const baseUrl = env.ANTHROPIC_BASE_URL || "";
    return { obj, modelValues, apiKeyField, apiKeyValue, baseUrl };
  } catch {
    return {
      obj: {},
      modelValues: {} as Record<string, string>,
      apiKeyField: "ANTHROPIC_AUTH_TOKEN",
      apiKeyValue: "",
      baseUrl: "",
    };
  }
}

/** Merge form fields back into a JSON object, return formatted string */
function mergeFormToJson(
  jsonStr: string,
  modelValues: Record<string, string>,
  apiKeyField: string,
  apiKeyValue: string,
  baseUrl: string,
): string {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonStr);
  } catch {
    obj = {};
  }
  const env = (obj.env as Record<string, unknown>) || {};

  // Remove all form-managed keys first
  for (const key of FORM_KEYS) {
    delete env[key];
  }

  // Set non-empty model values
  for (const key of MODEL_KEYS) {
    if (modelValues[key]) {
      env[key] = modelValues[key];
    }
  }

  // Set API key (only the selected field name)
  if (apiKeyValue) {
    env[apiKeyField] = apiKeyValue;
  }

  // Set base URL
  if (baseUrl) {
    env.ANTHROPIC_BASE_URL = baseUrl;
  }

  // Only include env if it has keys
  if (Object.keys(env).length > 0) {
    obj.env = env;
  } else {
    delete obj.env;
  }

  return JSON.stringify(obj, null, 2);
}

export function ConfigEditor({
  profile,
  onSave,
  onApply,
  onDuplicate,
  onDelete,
  isSaving,
}: ConfigEditorProps) {
  const parsed = parseContent(profile.content);

  const [modelValues, setModelValues] = useState(parsed.modelValues);
  const [apiKeyField, setApiKeyField] = useState(parsed.apiKeyField);
  const [apiKeyValue, setApiKeyValue] = useState(parsed.apiKeyValue);
  const [baseUrl, setBaseUrl] = useState(parsed.baseUrl);
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(parsed.obj, null, 2),
  );
  const [jsonError, setJsonError] = useState("");
  const [showDuplicateInput, setShowDuplicateInput] = useState(false);
  const [duplicateName, setDuplicateName] = useState("");

  // Reset state when profile changes
  useEffect(() => {
    const p = parseContent(profile.content);
    setModelValues(p.modelValues);
    setApiKeyField(p.apiKeyField);
    setApiKeyValue(p.apiKeyValue);
    setBaseUrl(p.baseUrl);
    setJsonText(JSON.stringify(p.obj, null, 2));
    setJsonError("");
    setShowDuplicateInput(false);
  }, [profile.name, profile.content]);

  // Form → JSON sync
  const syncFormToJson = useCallback(
    (newModelValues: Record<string, string>, newApiKeyField: string, newApiKeyValue: string, newBaseUrl: string) => {
      const merged = mergeFormToJson(jsonText, newModelValues, newApiKeyField, newApiKeyValue, newBaseUrl);
      setJsonText(merged);
      setJsonError("");
    },
    [jsonText],
  );

  const handleModelChange = (key: string, value: string) => {
    const next = { ...modelValues, [key]: value };
    setModelValues(next);
    syncFormToJson(next, apiKeyField, apiKeyValue, baseUrl);
  };

  const handleApiKeyFieldChange = (field: string) => {
    setApiKeyField(field);
    syncFormToJson(modelValues, field, apiKeyValue, baseUrl);
  };

  const handleApiKeyValueChange = (value: string) => {
    setApiKeyValue(value);
    syncFormToJson(modelValues, apiKeyField, value, baseUrl);
  };

  const handleBaseUrlChange = (value: string) => {
    setBaseUrl(value);
    syncFormToJson(modelValues, apiKeyField, apiKeyValue, value);
  };

  // JSON → Form sync
  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const obj = JSON.parse(text);
      setJsonError("");
      const env = obj.env || {};
      // Sync model fields
      const newModelValues: Record<string, string> = {};
      for (const key of MODEL_KEYS) {
        if (env[key]) newModelValues[key] = env[key];
      }
      setModelValues(newModelValues);
      // Sync API fields
      if (env.ANTHROPIC_API_KEY !== undefined) {
        setApiKeyField("ANTHROPIC_API_KEY");
        setApiKeyValue(env.ANTHROPIC_API_KEY || "");
      } else {
        setApiKeyField("ANTHROPIC_AUTH_TOKEN");
        setApiKeyValue(env.ANTHROPIC_AUTH_TOKEN || "");
      }
      setBaseUrl(env.ANTHROPIC_BASE_URL || "");
    } catch {
      setJsonError("Invalid JSON");
    }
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

      {/* Model Form */}
      <div className="mb-3.5">
        <ModelForm values={modelValues} onChange={handleModelChange} />
      </div>

      {/* API Form */}
      <div className="mb-3.5">
        <ApiForm
          apiKeyField={apiKeyField}
          apiKeyValue={apiKeyValue}
          baseUrl={baseUrl}
          onApiKeyFieldChange={handleApiKeyFieldChange}
          onApiKeyValueChange={handleApiKeyValueChange}
          onBaseUrlChange={handleBaseUrlChange}
        />
      </div>

      {/* JSON Editor */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-semibold">settings.json</div>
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
