import { useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import type { Category } from "../../lib/types";
import { useProjects } from "../../hooks/useProjects";
import { usePlatforms } from "../../hooks/useInstallations";
import { useRepos } from "../../hooks/useRepos";
import { ProjectAddDialog } from "../project/ProjectAddDialog";
import { RepoAddDialog } from "../repo/RepoAddDialog";

const categories: { id: Category | "all"; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "\u{1F4E6}" },
  { id: "skill", label: "Skills", icon: "\u{1F9E9}" },
  { id: "agent", label: "Agents", icon: "\u{1F916}" },
  { id: "rule", label: "Rules", icon: "\u{1F4CF}" },
  { id: "command", label: "Commands", icon: "\u{1F4CB}" },
];

export function Sidebar() {
  const navigate = useNavigate();
  const { category } = useParams<{ category: string }>();
  const { data: projects = [] } = useProjects();
  const { data: repos = [] } = useRepos();
  const [showAddProject, setShowAddProject] = useState(false);
  const [showAddRepo, setShowAddRepo] = useState(false);
  const location = useLocation();
  const { data: platforms = [] } = usePlatforms();

  return (
    <aside className="w-56 border-r border-gray-200 bg-white flex flex-col">
      <div className="p-4 border-b border-gray-200">
        <h1 className="text-lg font-bold">S-Switch</h1>
      </div>
      <nav className="flex-1 p-2 overflow-auto">
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1">Resources</div>
        {categories.map((cat) => {
          const detailMatch = location.pathname.match(/^\/resources\/detail\/([^/]+)\//);
          const detailCategory = detailMatch ? detailMatch[1] : null;
          const isActive = category === cat.id
            || (detailCategory != null && cat.id === detailCategory);
          return (
            <button key={cat.id} onClick={() => navigate(`/resources/${cat.id}`)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
                isActive ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
              }`}>
              <span>{cat.icon}</span>{cat.label}
            </button>
          );
        })}
        <div className="text-xs font-semibold text-gray-400 uppercase px-2 py-1 mt-4">Agents</div>
        {platforms.map((p) => (
          <button key={p.id} onClick={() => navigate(`/platforms/${p.id}`)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
              location.pathname === `/platforms/${p.id}` ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
            }`}>
            <span className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold text-white"
              style={{ backgroundColor: p.id === "claude_code" ? "#f97316" : p.id === "opencode" ? "#8b5cf6" : "#6b7280" }}>
              {p.id === "claude_code" ? "CC" : p.id === "opencode" ? "OC" : p.id.slice(0, 2).toUpperCase()}
            </span>
            {p.name}
          </button>
        ))}
        <div className="flex items-center justify-between mt-4 px-2 py-1">
          <span className="text-xs font-semibold text-gray-400 uppercase">Git Repos</span>
          <button onClick={() => setShowAddRepo(true)}
            className="text-xs text-blue-600 hover:text-blue-800">+ Add</button>
        </div>
        {repos.length === 0 ? (
          <p className="px-3 py-1 text-xs text-gray-400">No repos cloned.</p>
        ) : (
          repos.map((repo) => (
            <button key={repo.id} onClick={() => navigate(`/repos/${repo.id}`)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 ${
                location.pathname === `/repos/${repo.id}` ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
              }`}>
              <span className="text-xs">&#128230;</span>
              <span className="truncate">{repo.name}</span>
            </button>
          ))
        )}
        <div className="flex items-center justify-between mt-4 px-2 py-1">
          <span className="text-xs font-semibold text-gray-400 uppercase">Projects</span>
          <button onClick={() => setShowAddProject(true)}
            className="text-xs text-blue-600 hover:text-blue-800">+ Add</button>
        </div>
        {projects.length === 0 ? (
          <p className="px-3 py-1 text-xs text-gray-400">No projects registered.</p>
        ) : (
          projects.map((project) => (
            <button key={project.id} onClick={() => navigate(`/projects/${project.id}`)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm truncate ${
                location.pathname === `/projects/${project.id}` ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-gray-100"
              }`}>
              {project.name}
            </button>
          ))
        )}
      </nav>
      <div className="p-2 border-t border-gray-200">
        <button onClick={() => navigate("/settings")}
          className="w-full text-left px-3 py-2 rounded-md text-sm text-gray-700 hover:bg-gray-100">
          ⚙ Settings
        </button>
      </div>
      {showAddProject && (
        <ProjectAddDialog
          onClose={() => setShowAddProject(false)}
          onSuccess={() => setShowAddProject(false)}
        />
      )}
      {showAddRepo && (
        <RepoAddDialog
          onClose={() => setShowAddRepo(false)}
          onSuccess={(repo) => { setShowAddRepo(false); navigate(`/repos/${repo.id}`); }}
        />
      )}
    </aside>
  );
}
