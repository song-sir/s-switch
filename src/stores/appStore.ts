import { create } from "zustand";
import type { Category } from "../lib/types";

interface AppState {
  selectedPlatform: string;
  setSelectedPlatform: (platform: string) => void;
  selectedCategory: Category | "all";
  setSelectedCategory: (category: Category | "all") => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  selectedPlatform: "claude_code",
  setSelectedPlatform: (platform) => set({ selectedPlatform: platform }),
  selectedCategory: "all",
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  sidebarCollapsed: false,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
}));
