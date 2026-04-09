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
