import { create } from "zustand";
import { persist } from "zustand/middleware";

// Ephemeral shell chrome only. Tunable component state lives in the URL (nuqs),
// not here — this store never holds anything worth sharing or deep-linking.
export type WorkspaceTab = "preview" | "code";
// "new" is a freshness slice — its tab only appears once at least one entry is
// inside the New window (lib/registry/freshness).
export type CatalogFilter = "all" | "new";

export type StatsCorner = "tl" | "tr" | "bl" | "br";

// Desktop sidebar resize band. The default was 288px (`w-72`) until v3 of the store.
// The pre-paint script in app/layout.tsx reads the same clamps — keep in sync.
export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 230;
const SIDEBAR_OLD_DEFAULT = 288;

const clampWidth = (w: number) =>
  Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w));

interface UIState {
  /** Mobile off-canvas sidebar. */
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;

  /** Desktop sidebar width (px), drag-resizable and persisted. */
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;

  /** Active workspace tab. */
  activeTab: WorkspaceTab;
  setActiveTab: (tab: WorkspaceTab) => void;

  /** Sidebar fuzzy-search query. */
  search: string;
  setSearch: (query: string) => void;

  /** Sidebar catalog filter (All/New/Pro). */
  catalogFilter: CatalogFilter;
  setCatalogFilter: (filter: CatalogFilter) => void;

  /** Global command palette overlay (ephemeral — never persisted). */
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  togglePalette: () => void;

  /** A floating page overlay has claimed the screen corners (e.g. the cookbook
   * section nav), so corner-anchored chrome like GotoTop should stand down. */
  navOverlayOpen: boolean;
  setNavOverlayOpen: (open: boolean) => void;

  /** Manual pause of the previewed animation (ephemeral; reset per component). */
  paused: boolean;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;

  statsCorner: StatsCorner;
  setStatsCorner: (corner: StatsCorner) => void;
  statsCollapsed: boolean;
  setStatsCollapsed: (collapsed: boolean) => void;
  statsVisible: boolean;
  toggleStatsVisible: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarOpen: false,
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

      sidebarWidth: SIDEBAR_DEFAULT,
      setSidebarWidth: (width) => set({ sidebarWidth: clampWidth(width) }),

      activeTab: "preview",
      setActiveTab: (activeTab) => set({ activeTab }),

      search: "",
      setSearch: (search) => set({ search }),

      catalogFilter: "all",
      setCatalogFilter: (catalogFilter) => set({ catalogFilter }),

      paletteOpen: false,
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      togglePalette: () => set((state) => ({ paletteOpen: !state.paletteOpen })),

      navOverlayOpen: false,
      setNavOverlayOpen: (navOverlayOpen) => set({ navOverlayOpen }),

      paused: false,
      setPaused: (paused) => set({ paused }),
      togglePaused: () => set((state) => ({ paused: !state.paused })),

      statsCorner: "br",
      setStatsCorner: (statsCorner) => set({ statsCorner }),
      statsCollapsed: true,
      setStatsCollapsed: (statsCollapsed) => set({ statsCollapsed }),
      statsVisible: true,
      toggleStatsVisible: () =>
        set((state) => ({ statsVisible: !state.statsVisible })),
    }),
    {
      name: "sg-ui",
      // Width + catalog filter survive a reload; open/search/tab stay ephemeral.
      // lib/catalog-filter-script.ts reads this same key/shape before first
      // paint — change the shape here and that script goes quietly stale.
      partialize: (state) => ({
        sidebarWidth: state.sidebarWidth,
        catalogFilter: state.catalogFilter,
      }),
      // v1/v2 dropped the tiers and the Pro filter (anything but "new" is "all"); v3
      // moves an untouched old-default width to the new default, a dragged one stays.
      version: 3,
      migrate: (persisted, version) => {
        const state = persisted as Partial<{
          sidebarWidth: number;
          catalogFilter: string;
        }>;
        const untouched =
          version < 3 && (state.sidebarWidth ?? SIDEBAR_OLD_DEFAULT) === SIDEBAR_OLD_DEFAULT;
        return {
          sidebarWidth: untouched
            ? SIDEBAR_DEFAULT
            : clampWidth(state.sidebarWidth ?? SIDEBAR_DEFAULT),
          catalogFilter:
            state.catalogFilter === "new" ? ("new" as const) : ("all" as const),
        };
      },
    },
  ),
);
