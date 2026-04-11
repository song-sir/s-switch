import { create } from "zustand";
import type { Category } from "../lib/types";

interface AppState {
  selectedPlatform: string;
  setSelectedPlatform: (platform: string) => void;
  selectedCategory: Category | "all";
  setSelectedCategory: (category: Category | "all") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  // Track which directory resources are expanded (by resource name)
  expandedResources: Set<string>;
  toggleExpanded: (name: string) => void;
  // Track which categories are expanded on project page
  projectExpandedCategories: Set<string>;
  toggleProjectCategory: (category: string) => void;
  // Track which categories are expanded on platform pages (key: "platformId:category")
  platformExpandedCategories: Set<string>;
  togglePlatformCategory: (key: string) => void;
  // Track which tab is active on platform pages (key: platformId, value: "resources" | "config")
  platformActiveTab: Record<string, "resources" | "config">;
  setPlatformActiveTab: (platformId: string, tab: "resources" | "config") => void;
  opencodeConfigSubTab: "opencode" | "opencode_oh_my";
  setOpencodeConfigSubTab: (tab: "opencode" | "opencode_oh_my") => void;
  // Toast notification
  toast: { message: string; type: "success" | "error" } | null;
  showToast: (message: string, type: "success" | "error") => void;
  clearToast: () => void;
  // Track which categories are expanded on repo pages (key: "repoId:category")
  repoExpandedCategories: Set<string>;
  toggleRepoCategory: (key: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  selectedPlatform: "claude_code",
  setSelectedPlatform: (platform) => set({ selectedPlatform: platform }),
  selectedCategory: "all",
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  sidebarCollapsed: false,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  expandedResources: new Set(),
  toggleExpanded: (name) =>
    set((state) => {
      const next = new Set(state.expandedResources);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return { expandedResources: next };
    }),
  projectExpandedCategories: new Set(),
  toggleProjectCategory: (category) =>
    set((state) => {
      const next = new Set(state.projectExpandedCategories);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return { projectExpandedCategories: next };
    }),
  platformExpandedCategories: new Set(),
  togglePlatformCategory: (key) =>
    set((state) => {
      const next = new Set(state.platformExpandedCategories);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { platformExpandedCategories: next };
    }),
  platformActiveTab: {},
  setPlatformActiveTab: (platformId, tab) =>
    set((state) => ({
      platformActiveTab: { ...state.platformActiveTab, [platformId]: tab },
    })),
  opencodeConfigSubTab: "opencode",
  setOpencodeConfigSubTab: (tab) => set({ opencodeConfigSubTab: tab }),
  toast: null,
  showToast: (message, type) => {
    set({ toast: { message, type } });
    setTimeout(() => set({ toast: null }), 3000);
  },
  clearToast: () => set({ toast: null }),
  repoExpandedCategories: new Set(),
  toggleRepoCategory: (key) =>
    set((state) => {
      const next = new Set(state.repoExpandedCategories);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { repoExpandedCategories: next };
    }),
}));
