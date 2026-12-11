import type { Page } from "@playwright/test";
import { join } from "path";

/**
 * Replaces Google Maps with a stand-in that records what the app does with it, so tests can check
 * the maps, markers and camera moves without loading the real one. Call it before page.goto().
 */
export function installFakeGoogleMaps(page: Page) {
  return page.addInitScript({
    path: join(
      process.cwd(),
      "tests",
      "support",
      "fake-google-maps.browser.js",
    ),
  });
}

export interface MainMapState {
  /** Every main map created since the page loaded, including removed ones. */
  mapsCreated: number;
  moves: { type: string; position?: { lat: number; lng: number } }[];
  markers: { title: string; isActive: boolean; updates: number }[];
}

export function getMainMap(page: Page): Promise<MainMapState> {
  return page.evaluate(() => {
    const { maps, markers } = (window as any).fakeGoogleMaps;
    const map = maps[maps.length - 1];
    return {
      mapsCreated: maps.length,
      moves: map?.moves ?? [],
      markers: markers
        .filter((marker: any) => map && marker.map === map)
        .map((marker: any) => ({
          title: marker.options.title,
          // Other pins' icons are objects, and the user's position isn't clickable.
          isActive:
            marker.options.clickable && typeof marker.options.icon === "string",
          updates: marker.updates,
        })),
    };
  });
}

export function clickMarker(page: Page, title: string) {
  return page.evaluate((title) => {
    const { maps, markers } = (window as any).fakeGoogleMaps;
    markers
      .find(
        (marker: any) =>
          marker.map === maps[maps.length - 1] &&
          marker.options.title === title,
      )
      .listeners.click();
  }, title);
}
