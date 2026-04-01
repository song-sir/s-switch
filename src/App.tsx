import { useEffect, useRef } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Sidebar } from "./components/layout/Sidebar";
import { ResourcesPage } from "./pages/ResourcesPage";
import { ResourceDetailPage } from "./pages/ResourceDetailPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ProjectPage } from "./pages/ProjectPage";

function App() {
  const mainRef = useRef<HTMLElement>(null);
  const location = useLocation();
  const scrollPositions = useRef<Record<string, number>>({});
  const prevPath = useRef(location.pathname);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    // Save scroll position of the previous page
    scrollPositions.current[prevPath.current] = el.scrollTop;
    prevPath.current = location.pathname;

    // Restore scroll position if we've been here before, otherwise scroll to top
    const saved = scrollPositions.current[location.pathname];
    el.scrollTop = saved ?? 0;
  }, [location.pathname]);

  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main ref={mainRef} className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<ResourcesPage />} />
          <Route path="/resources/detail/:category/:name" element={<ResourceDetailPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
