interface Props {
  resourceName: string;
  sourcePath: string;
  onSkip: () => void;
  onOverwrite: () => void;
}

export function ResourceOverwriteDialog({ resourceName, sourcePath, onSkip, onOverwrite }: Props) {
  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md">
        <h2 className="text-lg font-semibold text-amber-600 mb-2">Resource Already Exists</h2>
        <p className="text-sm text-gray-700 mb-1">
          <strong>{resourceName}</strong> already exists in your resources.
        </p>
        <p className="text-sm text-gray-500 mb-4 break-all">
          New source: {sourcePath}
        </p>
        <p className="text-sm text-gray-600 mb-4">
          Do you want to overwrite it with the new file?
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onSkip}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
          >
            Skip
          </button>
          <button
            onClick={onOverwrite}
            className="px-4 py-2 text-sm bg-amber-600 text-white rounded-md hover:bg-amber-700"
          >
            Overwrite
          </button>
        </div>
      </div>
    </div>
  );
}
