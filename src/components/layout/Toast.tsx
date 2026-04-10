import { useAppStore } from "../../stores/appStore";

export function Toast() {
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);

  if (!toast) return null;

  const isError = toast.type === "error";

  return (
    <div className="fixed bottom-4 right-4 z-50 animate-slide-up">
      <div
        className={`flex items-center gap-2 px-4 py-2.5 rounded-lg shadow-lg text-sm ${
          isError
            ? "bg-red-50 text-red-700 border border-red-200"
            : "bg-green-50 text-green-700 border border-green-200"
        }`}
      >
        <span>{isError ? "\u2718" : "\u2714"}</span>
        <span>{toast.message}</span>
        <button
          onClick={clearToast}
          className="ml-2 opacity-50 hover:opacity-100"
        >
          {"\u00d7"}
        </button>
      </div>
    </div>
  );
}
