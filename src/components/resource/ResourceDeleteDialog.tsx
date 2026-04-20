import { useState } from "react";

interface Props {
  resourceName: string;
  category: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function ResourceDeleteDialog({ resourceName, category, onClose, onConfirm }: Props) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-red-600 mb-2">Delete Resource</h2>
        <p className="text-sm text-gray-700 mb-3">
          Are you sure you want to permanently delete{" "}
          <strong>{resourceName}</strong> ({category})?
        </p>
        <p className="text-sm text-gray-500 mb-3">
          Any installed symlinks will be automatically removed.
        </p>
        <div className="flex items-center gap-2 mb-4">
          <input
            type="checkbox"
            id="confirm-delete-resource"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="rounded border-gray-300"
          />
          <label htmlFor="confirm-delete-resource" className="text-sm text-gray-700">
            I understand this action cannot be undone
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!confirmed}
            className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
