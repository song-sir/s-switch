import { useParams } from "react-router-dom";
import { Header } from "../components/layout/Header";
import { useProjects } from "../hooks/useProjects";

export function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const { data: projects = [] } = useProjects();
  const project = projects.find((p) => p.id === id);

  if (!project) {
    return (
      <div>
        <Header title="Project Not Found" />
        <p className="text-gray-500">The project could not be found. It may not have been registered yet.</p>
      </div>
    );
  }

  return (
    <div>
      <Header title={project.name} />
      <div className="max-w-lg">
        <div className="border border-gray-200 rounded-md p-4 bg-white">
          <div className="mb-3">
            <span className="text-xs font-semibold text-gray-400 uppercase">Name</span>
            <p className="text-sm">{project.name}</p>
          </div>
          <div className="mb-3">
            <span className="text-xs font-semibold text-gray-400 uppercase">Path</span>
            <p className="text-sm text-gray-600">{project.path}</p>
          </div>
          {project.created_at && (
            <div>
              <span className="text-xs font-semibold text-gray-400 uppercase">Registered</span>
              <p className="text-sm text-gray-600">{project.created_at}</p>
            </div>
          )}
        </div>
        <p className="mt-4 text-sm text-gray-400">Resource installations for this project will appear here in a future update.</p>
      </div>
    </div>
  );
}
