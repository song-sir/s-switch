import { useState } from "react";

interface ApiFormProps {
  apiKeyField: string;
  apiKeyValue: string;
  baseUrl: string;
  onApiKeyFieldChange: (field: string) => void;
  onApiKeyValueChange: (value: string) => void;
  onBaseUrlChange: (value: string) => void;
}

export function ApiForm({
  apiKeyField,
  apiKeyValue,
  baseUrl,
  onApiKeyFieldChange,
  onApiKeyValueChange,
  onBaseUrlChange,
}: ApiFormProps) {
  const [showKey, setShowKey] = useState(false);

  return (
    <div className="bg-gray-50 p-3.5 rounded-lg">
      <div className="text-sm font-semibold mb-2.5">API Settings</div>
      <div className="grid grid-cols-[240px_1fr] gap-2 items-center">
        <select
          value={apiKeyField}
          onChange={(e) => onApiKeyFieldChange(e.target.value)}
          className="text-xs font-mono text-gray-500 bg-white border border-gray-200 rounded px-1 py-1.5 focus:outline-none focus:border-blue-400"
        >
          <option value="ANTHROPIC_AUTH_TOKEN">ANTHROPIC_AUTH_TOKEN</option>
          <option value="ANTHROPIC_API_KEY">ANTHROPIC_API_KEY</option>
        </select>
        <div className="flex gap-1">
          <input
            type={showKey ? "text" : "password"}
            value={apiKeyValue}
            onChange={(e) => onApiKeyValueChange(e.target.value)}
            placeholder="sk-ant-..."
            className="flex-1 px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="px-2 py-1 text-xs border border-gray-200 rounded bg-white hover:bg-gray-50 whitespace-nowrap"
          >
            {showKey ? "Hide" : "Show"}
          </button>
        </div>
        <span className="text-xs text-gray-500 font-mono">ANTHROPIC_BASE_URL</span>
        <input
          value={baseUrl}
          onChange={(e) => onBaseUrlChange(e.target.value)}
          placeholder="https://api.anthropic.com (default)"
          className="px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
        />
      </div>
    </div>
  );
}
