"use client";

import { useMapStore } from "@/lib/store";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import {
  fetchMapPins,
  getLocationSlugFromPath,
  getMapSearch,
  getPinsStaleTime,
  MapPin,
} from "./map-pins";
import { usePreviousRoute } from "./use-previous-route";

/**
 * The search whose pins the map shows. A location's page has no search of its own, so it keeps the
 * last list's: the one seen since the app loaded or, after a refresh, the one in the cookie.
 * It is null for a location opened directly, with no list visited before.
 */
function useMapSearch(locationSlug: string | undefined): string | null {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const previousRoute = usePreviousRoute();
  const lastMapSearch = useMapStore((state) => state.lastMapSearch);
  const setLastMapSearch = useMapStore((state) => state.setLastMapSearch);

  const listSearch = locationSlug
    ? null
    : getMapSearch(`${pathname}?${searchParams?.toString() ?? ""}`);

  useEffect(() => {
    if (listSearch) setLastMapSearch(listSearch);
  }, [listSearch, setLastMapSearch]);

  return (
    listSearch ??
    lastMapSearch ??
    (previousRoute ? getMapSearch(previousRoute) : null)
  );
}

/**
 * The location that is open or opening. Uses the one just clicked until its page has loaded, or
 * until something else is opened instead.
 */
function useActiveLocationSlug(
  pathLocationSlug: string | undefined,
): string | undefined {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openingSlug = useMapStore((state) => state.openingLocationSlug);
  const setOpeningSlug = useMapStore((state) => state.setOpeningLocationSlug);

  useEffect(() => {
    setOpeningSlug(null);
  }, [pathname, searchParams, setOpeningSlug]);

  // Going back before the page has loaded leaves the path as it was.
  useEffect(() => {
    const onPopState = () => setOpeningSlug(null);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [setOpeningSlug]);

  return openingSlug ?? pathLocationSlug;
}

export function useMapPins(): {
  pins: MapPin[] | undefined;
  /** The search `pins` belongs to. Behind the current one while new pins load. */
  pinsSearch: string | null;
  isLoading: boolean;
  locationSlug: string | undefined;
} {
  const pathLocationSlug = getLocationSlugFromPath(usePathname());
  const locationSlug = useActiveLocationSlug(pathLocationSlug);
  const mapSearch = useMapSearch(pathLocationSlug);

  const { data, isFetching, isPlaceholderData, isStale, refetch } = useQuery({
    queryKey: ["map-pins", mapSearch],
    queryFn: async ({ signal }) => ({
      search: mapSearch,
      pins: await fetchMapPins(mapSearch!, signal),
    }),
    enabled: mapSearch !== null,
    staleTime: getPinsStaleTime(mapSearch),
    // Keep showing the last search's pins until the new ones arrive.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });

  // The map stays mounted, so nothing else reloads old pins when someone returns to the same list.
  useEffect(() => {
    if (!pathLocationSlug && mapSearch !== null && isStale && !isFetching) {
      refetch();
    }
    // Only when moving between pages, not at the moment the pins become stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathLocationSlug]);

  return {
    pins: data?.pins,
    pinsSearch: data?.search ?? null,
    isLoading: isFetching && (!data || isPlaceholderData),
    locationSlug,
  };
}
