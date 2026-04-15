import { useEffect, useRef, useCallback } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import { useQueryClient } from "@tanstack/react-query";
import { Sidebar } from "./components/layout/Sidebar";
import { Toast } from "./components/layout/Toast";
import { ResourcesPage } from "./pages/ResourcesPage";
import { ResourceDetailPage } from "./pages/ResourceDetailPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ProjectPage } from "./pages/ProjectPage";
import { PlatformPage } from "./pages/PlatformPage";
import { RepoPage } from "./pages/RepoPage";

function ScrollRestorer({ mainRef }: { mainRef: React.RefObject<HTMLElement | null> }) {
  const location = useLocation();
  const scrollMap = useRef<Record<string, number>>({});
  const currentPath = useRef(location.pathname);

  // Continuously track scroll position of current page
  const handleScroll = useCallback(() => {
    const el = mainRef.current;
    if (el) {
      scrollMap.current[currentPath.current] = el.scrollTop;
    }
  }, [mainRef]);

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [mainRef, handleScroll]);

  // On route change: restore saved scroll position after content renders
  useEffect(() => {
    currentPath.current = location.pathname;
    const el = mainRef.current;
    if (!el) return;

    const targetScroll = scrollMap.current[location.pathname] ?? 0;

    // Try restoring scroll after content has had time to render.
    // We use a MutationObserver to wait for DOM changes to settle,
    // with a fallback timeout.
    if (targetScroll === 0) {
      el.scrollTop = 0;
      return;
    }

    let restored = false;
    const tryRestore = () => {
      if (restored) return;
      if (el.scrollHeight >= targetScroll + el.clientHeight * 0.5) {
        el.scrollTop = targetScroll;
        restored = true;
      }
    };

    // Attempt on multiple frames as content loads
    const raf1 = requestAnimationFrame(tryRestore);
    const raf2 = requestAnimationFrame(() => requestAnimationFrame(tryRestore));
    const timer = setTimeout(() => {
      // Final attempt after async data likely loaded
      el.scrollTop = targetScroll;
      restored = true;
    }, 300);

    const observer = new MutationObserver(tryRestore);
    observer.observe(el, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [location.pathname, mainRef]);

  return null;
}

function App() {
  const mainRef = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const unlisten = listen<{ platform_id: string }>("profile-changed", (event) => {
      const { platform_id } = event.payload;
      queryClient.invalidateQueries({ queryKey: ["config-profiles", platform_id] });
      queryClient.invalidateQueries({ queryKey: ["config-meta", platform_id] });
      queryClient.invalidateQueries({ queryKey: ["config-profile", platform_id] });
    });
    return () => { unlisten.then((fn) => fn()); };
  }, [queryClient]);

  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main ref={mainRef} className="flex-1 p-6 overflow-auto">
        <ScrollRestorer mainRef={mainRef} />
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<ResourcesPage />} />
          <Route path="/resources/detail/:category/:name" element={<ResourceDetailPage />} />
          <Route path="/projects/:id" element={<ProjectPage />} />
          <Route path="/platforms/:platformId" element={<PlatformPage />} />
          <Route path="/repos/:repoId" element={<RepoPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
      <Toast />
    </div>
  );
}

export default App;
