interface HeaderProps {
  title: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  actions?: React.ReactNode;
}

export function Header({ title, onRefresh, isRefreshing, actions }: HeaderProps) {
  return (
    <div className="flex items-center justify-between mb-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="flex gap-2">
        {actions}
        {onRefresh && (
          <button onClick={onRefresh} disabled={isRefreshing}
            className="px-3 py-1.5 text-sm bg-white border border-gray-200 rounded-md hover:bg-gray-50 disabled:opacity-50">
            {isRefreshing ? "Refreshing..." : "\u{1F504} Refresh"}
          </button>
        )}
      </div>
    </div>
  );
}
