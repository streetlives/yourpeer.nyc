import type { MapPin } from "@/components/map-pins";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface FiltersStore {
  isOpen: boolean;
  resultsCount?: number;
  updateResultCount: (count: number) => void;
  open: () => void;
  close: () => void;
  isLoading: boolean;
  setLoading: (value: boolean) => void;
  isDetailPanelLoading: boolean;
  setDetailPanelLoading: (value: boolean) => void;
}

export const useFilters = create<FiltersStore>((set) => ({
  isOpen: false,
  resultsCount: 0,
  isLoading: false,
  open: () => set({ isOpen: true }),
  close: () => set({ isOpen: false }),
  updateResultCount: (count: number) => set({ resultsCount: count }),
  setLoading: (value) => set({ isLoading: value }),
  isDetailPanelLoading: false,
  setDetailPanelLoading: (value) => set({ isDetailPanelLoading: value }),
}));

interface ViewStore {
  showMapViewOnMobile: boolean;
  setShowMapViewOnMobile: (value: boolean) => void;
}

export const useViewStore = create<ViewStore>()(
  persist(
    (set) => ({
      showMapViewOnMobile: false,
      setShowMapViewOnMobile: (value: boolean) =>
        set({ showMapViewOnMobile: value }),
    }),
    {
      name: "view-store", // storage key name
    },
  ),
);

interface MapStore {
  /** The last list page's search, see getMapSearch. */
  lastMapSearch: string | null;
  setLastMapSearch: (value: string) => void;
  /** The location just clicked. Next.js only changes the path once its page has loaded. */
  openingLocationSlug: string | null;
  setOpeningLocationSlug: (value: string | null) => void;
  /** The open location, for the map to show even when it isn't one of the search's pins. */
  locationDetailPin: MapPin | null;
  setLocationDetailPin: (value: MapPin) => void;
}

export const useMapStore = create<MapStore>((set) => ({
  lastMapSearch: null,
  setLastMapSearch: (value) => set({ lastMapSearch: value }),
  openingLocationSlug: null,
  setOpeningLocationSlug: (value) => set({ openingLocationSlug: value }),
  locationDetailPin: null,
  setLocationDetailPin: (value) => set({ locationDetailPin: value }),
}));
