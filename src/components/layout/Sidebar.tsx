import { useNavigate, useParams } from "react-router-dom";
import type { Category } from "../../lib/types";

const categories: { id: Category | "all"; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "\u{1F4E6}" },
  { id: "skill", label: "Skills", icon: "\u{1F9E9}" },
  { id: "agent", label: "Agents", icon: "\u{1F916}" },
  { id: "rule", label: "Rules", icon: "\u{1F4CF}" },
  { id: "common", label: "Common", icon: "\u{1F4CB}" },
];

export function Sidebar() {
  const navigate = useNavigate();
  const { category } = useParams<{ category: string }>();

  return (
    <aside className="w-56 border-r border-gray-200 bg-white flex flex-col">
      <div className="p-4 border-b border-gray-200">
        <h1 className="text-lg font-bold">S-Switch</h1>
      </div>
      <nav className="flex-1 p-2">
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1">Resources</div>
        {categories.map((cat) => (
          <button key={cat.id} onClick={() => navigate(`/resources/${cat.id}`)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
              category === cat.id ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
            }`}>
            <span>{cat.icon}</span>{cat.label}
          </button>
        ))}
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1 mt-4">Projects</div>
        <p className="px-3 py-1 text-xs text-gray-400">Coming soon...</p>
      </nav>
      <div className="p-2 border-t border-gray-200">
        <button onClick={() => navigate("/settings")}
          className="w-full text-left px-3 py-2 rounded-md text-sm text-gray-700 hover:bg-gray-100">
          \u2699 Settings
        </button>
      </div>
    </aside>
  );
}
