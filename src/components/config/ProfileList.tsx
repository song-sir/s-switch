import { useState } from "react";
import type { ConfigProfile } from "../../lib/types";

interface ProfileListProps {
  profiles: ConfigProfile[];
  selectedProfile: string;
  onSelect: (name: string) => void;
  onCreate: (name: string) => void;
}

export function ProfileList({ profiles, selectedProfile, onSelect, onCreate }: ProfileListProps) {
  const [showInput, setShowInput] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Name is required");
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      setError("Only letters, numbers, hyphens, underscores");
      return;
    }
    if (profiles.some((p) => p.name === trimmed)) {
      setError("Profile already exists");
      return;
    }
    onCreate(trimmed);
    setNewName("");
    setShowInput(false);
    setError("");
  };

  return (
    <div className="w-[170px] shrink-0">
      <div className="text-[11px] text-gray-400 uppercase font-semibold mb-2">Profiles</div>
      <div className="space-y-1.5">
        {profiles.map((profile) => {
          const isSelected = profile.name === selectedProfile;
          const isActive = profile.is_active;
          return (
            <div
              key={profile.name}
              onClick={() => onSelect(profile.name)}
              className={`p-2.5 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? "bg-green-50 border-[1.5px] border-green-500"
                  : isSelected
                    ? "bg-blue-50 border-[1.5px] border-blue-500"
                    : "bg-gray-50 border-[1.5px] border-transparent hover:bg-gray-100"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-sm ${isSelected || isActive ? "font-medium" : ""}`}>
                  {profile.name}
                </span>
                {isActive && (
                  <span className="w-2 h-2 rounded-full bg-green-500 shrink-0" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showInput ? (
        <div className="mt-1.5">
          <input
            autoFocus
            value={newName}
            onChange={(e) => { setNewName(e.target.value); setError(""); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
              if (e.key === "Escape") { setShowInput(false); setNewName(""); setError(""); }
            }}
            placeholder="profile-name"
            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
          />
          {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
          <div className="flex gap-1 mt-1">
            <button
              onClick={handleCreate}
              className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Create
            </button>
            <button
              onClick={() => { setShowInput(false); setNewName(""); setError(""); }}
              className="text-xs px-2 py-1 text-gray-500 hover:text-gray-700"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div
          onClick={() => setShowInput(true)}
          className="mt-1.5 p-2.5 border-[1.5px] border-dashed border-gray-300 rounded-lg text-center text-gray-400 text-sm cursor-pointer hover:border-gray-400 hover:text-gray-500"
        >
          + New Profile
        </div>
      )}
    </div>
  );
}
