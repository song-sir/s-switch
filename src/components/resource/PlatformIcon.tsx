interface PlatformIconProps {
  platformId: string;
  platformName: string;
  active: boolean;
  onClick: () => void;
  loading?: boolean;
}

const platformStyles: Record<string, { activeGradient: string; activeShadow: string }> = {
  claude_code: {
    activeGradient: "bg-gradient-to-br from-amber-600 to-amber-400",
    activeShadow: "shadow-[0_0_12px_rgba(217,119,6,0.27)]",
  },
  opencode: {
    activeGradient: "bg-gradient-to-br from-emerald-600 to-emerald-400",
    activeShadow: "shadow-[0_0_12px_rgba(16,185,129,0.27)]",
  },
};

const platformSvgs: Record<string, (color: string) => React.ReactNode> = {
  claude_code: (color: string) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"
        stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  opencode: (color: string) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"
        stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" stroke={color} strokeWidth="2" />
    </svg>
  ),
};

export function PlatformIcon({ platformId, platformName, active, onClick, loading }: PlatformIconProps) {
  const style = platformStyles[platformId] ?? platformStyles.claude_code;
  const renderSvg = platformSvgs[platformId];

  const activeClass = `${style.activeGradient} ${style.activeShadow}`;
  const inactiveClass = "bg-gray-700 border border-gray-600";

  return (
    <button
      onClick={onClick}
      disabled={loading}
      title={`${platformName} — ${active ? "已安装（点击卸载）" : "未安装（点击安装）"}`}
      className={`w-10 h-10 rounded-lg flex items-center justify-center cursor-pointer transition-all duration-200 hover:scale-105 disabled:opacity-50 ${
        active ? activeClass : inactiveClass
      }`}
    >
      {renderSvg ? renderSvg(active ? "white" : "#555") : <span className="text-xs">{platformId.slice(0, 2).toUpperCase()}</span>}
    </button>
  );
}
