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
}));
