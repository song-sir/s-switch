import { useState, useEffect } from "react";
import { ProfileList } from "./ProfileList";
import { ConfigEditor } from "./ConfigEditor";
import {
  useInitConfigProfiles,
  useConfigProfiles,
  useSaveConfigProfile,
  useDeleteConfigProfile,
  useApplyConfigProfile,
} from "../../hooks/useConfigProfiles";

interface ConfigPanelProps {
  platformId: string;
}

export function ConfigPanel({ platformId }: ConfigPanelProps) {
  const { data: meta, isLoading: metaLoading } = useInitConfigProfiles(platformId);
  const { data: profiles = [], isLoading: profilesLoading } = useConfigProfiles(
    platformId,
    !!meta,
  );

  const [selectedProfile, setSelectedProfile] = useState("");

  const saveMutation = useSaveConfigProfile(platformId);
  const deleteMutation = useDeleteConfigProfile(platformId);
  const applyMutation = useApplyConfigProfile(platformId);

  // Auto-select active profile on first load, or when selected profile is deleted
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
    // Will auto-select via useEffect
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
        <ConfigEditor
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
