import { Routes, Route, Navigate } from "react-router-dom";

function App() {
  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <aside className="w-56 border-r border-gray-200 bg-white p-4">
        <h1 className="text-lg font-bold mb-4">S-Switch</h1>
        <p className="text-sm text-gray-500">Sidebar placeholder</p>
      </aside>
      <main className="flex-1 p-6 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/resources/all" replace />} />
          <Route path="/resources/:category" element={<div>Resources Page</div>} />
          <Route path="/projects/:id" element={<div>Project Page</div>} />
          <Route path="/settings" element={<div>Settings Page</div>} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
