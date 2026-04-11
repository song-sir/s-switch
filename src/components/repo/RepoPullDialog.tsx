interface Props {
  repoName: string;
  files: string[];
  onClose: () => void;
  onForcePull: () => void;
}

export function RepoPullDialog({ repoName, files, onClose, onForcePull }: Props) {
  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-amber-600 mb-2">Pull Conflict</h2>
        <p className="text-sm text-gray-700 mb-3">
          The repository has local modifications:
        </p>
        <ul className="text-xs text-gray-500 space-y-0.5 list-disc pl-4 mb-3 max-h-40 overflow-auto">
          {files.map((f, i) => (
            <li key={i} className="font-mono">{f}</li>
          ))}
        </ul>
        <p className="text-sm text-gray-700 mb-4">
          Discard local changes and force pull?
        </p>
        <p className="text-xs text-gray-400 bg-gray-50 p-2 rounded mt-2">
          If this is your own repo, commit changes first:
          <br />
          <code className="text-xs">cd ~/.s-switch/repos/{repoName}</code>
          <br />
          <code className="text-xs">git add . &amp;&amp; git commit -m "message"</code>
        </p>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose}
            className="px-4 py-2 text-sm text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50">
            Cancel
          </button>
          <button onClick={() => { onForcePull(); onClose(); }}
            className="px-4 py-2 text-sm bg-amber-600 text-white rounded-md hover:bg-amber-700">
            Discard &amp; Pull
          </button>
        </div>
      </div>
    </div>
  );
}
