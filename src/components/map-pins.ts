// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import {
  LOCATION_ROUTE,
  OPEN_PARAM,
  PAGE_PARAM,
  SimplifiedLocationData,
  SORT_BY_QUERY_PARAM,
} from "./common";

export const MAP_PINS_API_PATH = "/api/map-pins";

/** The parts of a location the map needs to draw its pin. */
export type MapPin = Pick<
  SimplifiedLocationData,
  "id" | "name" | "slug" | "position" | "closed"
>;

export function toMapPin({ id, name, slug, position, closed }: MapPin): MapPin {
  return {
    id,
    name,
    slug,
    position: { coordinates: position.coordinates },
    closed,
  };
}

// The map shows every result, so these change the list but not the pins. Anything else in the URL
// counts as part of the search: a filter wrongly left out here would show the wrong pins, while an
// unrelated parameter only costs an extra request.
const PARAMS_THAT_DO_NOT_CHANGE_PINS = [PAGE_PARAM, SORT_BY_QUERY_PARAM];

/**
 * Reduces a list page's URL to the part that decides its pins, e.g. "/food?open=yes". Two URLs with
 * the same result share their pins.
 */
export function getMapSearch(url: string): string {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  PARAMS_THAT_DO_NOT_CHANGE_PINS.forEach((param) => searchParams.delete(param));
  searchParams.sort();
  const query = searchParams.toString();
  return `${pathname.replace(/\/+$/, "")}${query ? `?${query}` : ""}`;
}

/** The slug in a location details path, or undefined on every other page. */
export function getLocationSlugFromPath(
  pathname: string | null,
): string | undefined {
  const [, route, slug] = (pathname || "").split("/");
  if (route !== LOCATION_ROUTE || !slug) return undefined;
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

const MINUTE_MS = 60 * 1000;

/** How long pins are reused before they are loaded again. */
export function getPinsStaleTime(mapSearch: string | null): number {
  const isOpenNowSearch =
    !!mapSearch &&
    new URL(mapSearch, "http://localhost").searchParams.has(OPEN_PARAM);
  return isOpenNowSearch ? MINUTE_MS : 5 * MINUTE_MS;
}

export async function fetchMapPins(
  mapSearch: string,
  signal?: AbortSignal,
): Promise<MapPin[]> {
  const response = await fetch(`${MAP_PINS_API_PATH}${mapSearch}`, { signal });
  if (!response.ok) {
    throw new Error(`Failed to load the map pins: ${response.status}`);
  }
  return response.json();
}
