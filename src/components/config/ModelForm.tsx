interface ModelFormProps {
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

const MODEL_FIELDS = [
  { key: "ANTHROPIC_MODEL", label: "ANTHROPIC_MODEL" },
  { key: "ANTHROPIC_SMALL_FAST_MODEL", label: "ANTHROPIC_SMALL_FAST_MODEL" },
  { key: "ANTHROPIC_REASONING_MODEL", label: "ANTHROPIC_REASONING_MODEL" },
  { key: "ANTHROPIC_DEFAULT_HAIKU_MODEL", label: "ANTHROPIC_DEFAULT_HAIKU_MODEL" },
  { key: "ANTHROPIC_DEFAULT_SONNET_MODEL", label: "ANTHROPIC_DEFAULT_SONNET_MODEL" },
  { key: "ANTHROPIC_DEFAULT_OPUS_MODEL", label: "ANTHROPIC_DEFAULT_OPUS_MODEL" },
];

export function ModelForm({ values, onChange }: ModelFormProps) {
  return (
    <div className="bg-gray-50 p-3.5 rounded-lg">
      <div className="text-sm font-semibold mb-2.5">Model Settings</div>
      <div className="grid grid-cols-[240px_1fr] gap-2 items-center">
        {MODEL_FIELDS.map((field) => (
          <label key={field.key} className="contents">
            <span className="text-xs text-gray-500 font-mono">{field.label}</span>
            <input
              value={values[field.key] || ""}
              onChange={(e) => onChange(field.key, e.target.value)}
              placeholder="Optional"
              className="px-2 py-1.5 text-sm border border-gray-200 rounded bg-white focus:outline-none focus:border-blue-400"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
