import ClaudeSvg from "../../icons/extracted/claude.svg?url";
import OpenCodeSvg from "../../icons/extracted/opencode-logo-light.svg?url";

interface PlatformIconProps {
  platformId: string;
  platformName: string;
  active: boolean;
  onClick: () => void;
  loading?: boolean;
}

const platformConfig: Record<string, { icon: string; activeClass: string }> = {
  claude_code: {
    icon: ClaudeSvg,
    activeClass:
      "bg-orange-500/10 ring-1 ring-orange-500/20 hover:bg-orange-500/20",
  },
  opencode: {
    icon: OpenCodeSvg,
    activeClass:
      "bg-emerald-500/10 ring-1 ring-emerald-500/20 hover:bg-emerald-500/20",
  },
};

export function PlatformIcon({ platformId, platformName, active, onClick, loading }: PlatformIconProps) {
  const config = platformConfig[platformId];
  const iconSrc = config?.icon;

  return (
    <button
      onClick={onClick}
      disabled={loading}
      title={`${platformName} — ${active ? "已安装（点击卸载）" : "未安装（点击安装）"}`}
      className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-all duration-200 hover:scale-105 disabled:opacity-50 ${
        active ? config?.activeClass ?? "" : "opacity-30 hover:opacity-60"
      }`}
    >
      {iconSrc ? (
        <img
          src={iconSrc}
          width={18}
          height={18}
          alt={platformName}
          className={active ? "" : "grayscale"}
          loading="lazy"
        />
      ) : (
        <span className="text-xs font-medium">{platformId.slice(0, 2).toUpperCase()}</span>
      )}
    </button>
  );
}
