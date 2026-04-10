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
  const showToast = useAppStore((s) => s.showToast);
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
    try {
      await saveMutation.mutateAsync({ profileName: selectedProfile, content });
      showToast("Profile saved", "success");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "Unknown error";
      showToast(`Save failed: ${msg}`, "error");
    }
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
  { key: "opencode_oh_my" as const, label: "oh-my-openagent" },
];

export function ConfigPanel({ platformId }: ConfigPanelProps) {
  const subTab = useAppStore((s) => s.opencodeConfigSubTab);
  const setSubTab = useAppStore((s) => s.setOpencodeConfigSubTab);

  // Claude Code: render directly
  if (platformId === "claude_code") {
    return <ConfigPanelInner configType="claude_code" EditorComponent={ConfigEditor} />;
  }

  // OpenCode: sub-tabs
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
