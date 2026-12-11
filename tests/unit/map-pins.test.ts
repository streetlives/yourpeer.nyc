import { describe, expect, it } from "vitest";
import {
  getLocationSlugFromPath,
  getMapSearch,
  getPinsStaleTime,
  toMapPin,
} from "@/components/map-pins";

describe("getMapSearch", () => {
  it("ignores the page and sort order, which don't change the pins", () => {
    expect(getMapSearch("/food?page=2&sortBy=nearby")).toBe("/food");
  });

  it("gives the same result whatever order the filters are in", () => {
    expect(getMapSearch("/food?open=yes&age=20")).toBe(
      getMapSearch("/food?age=20&open=yes&page=3"),
    );
  });

  it("tells different routes, subcategories and filters apart", () => {
    const searches = [
      "/locations",
      "/food",
      "/food/soup-kitchens",
      "/food?open=yes",
      "/food?search=soup",
      "/food?search=soup&aiSearch=true",
    ].map(getMapSearch);
    expect(new Set(searches).size).toBe(searches.length);
  });

  it("keeps special characters in a search", () => {
    const search = getMapSearch(
      `/locations?search=${encodeURIComponent("food & café")}`,
    );
    expect(new URL(search, "http://localhost").searchParams.get("search")).toBe(
      "food & café",
    );
  });

  it("drops trailing slashes and an empty query string", () => {
    expect(getMapSearch("/locations/?")).toBe("/locations");
  });
});

describe("getLocationSlugFromPath", () => {
  it("returns the slug on a location's page only", () => {
    expect(getLocationSlugFromPath("/locations/some-place")).toBe("some-place");
    expect(getLocationSlugFromPath("/locations")).toBeUndefined();
    expect(getLocationSlugFromPath("/locations/")).toBeUndefined();
    expect(getLocationSlugFromPath("/food/soup-kitchens")).toBeUndefined();
    expect(getLocationSlugFromPath(null)).toBeUndefined();
  });

  it("decodes the slug, and copes with a malformed one", () => {
    expect(getLocationSlugFromPath("/locations/caf%C3%A9")).toBe("café");
    expect(getLocationSlugFromPath("/locations/100%")).toBe("100%");
  });
});

describe("getPinsStaleTime", () => {
  it("reuses pins for less time when searching for what's open now", () => {
    expect(getPinsStaleTime("/food")).toBe(5 * 60 * 1000);
    expect(getPinsStaleTime("/food?open=yes")).toBe(60 * 1000);
    expect(getPinsStaleTime(null)).toBe(5 * 60 * 1000);
  });
});

describe("toMapPin", () => {
  it("keeps only what the map needs", () => {
    const pin = {
      id: "1",
      name: "A place",
      slug: "a-place",
      position: { coordinates: [-73.9, 40.7] as [number, number] },
      closed: false,
    };
    const location = {
      ...pin,
      description: "Long text",
      position: { ...pin.position, type: "Point" },
    };
    expect(toMapPin(location)).toEqual(pin);
  });
});
