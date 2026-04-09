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
