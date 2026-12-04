// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/map-container-component", () => ({
  getMapContainerData: vi.fn(),
}));

import { GET } from "@/app/api/map-pins/[...path]/route";
import { getMapContainerData } from "@/components/map-container-component";

const getData = vi.mocked(getMapContainerData);

function get(url: string) {
  const path = url.split("?")[0].split("/").filter(Boolean);
  return GET(new NextRequest(`http://localhost/api/map-pins${url}`), {
    params: Promise.resolve({ path }),
  });
}

describe("GET /api/map-pins", () => {
  beforeEach(() => {
    getData.mockReset().mockResolvedValue([]);
  });

  it("searches with the page's route, subcategory and filters", async () => {
    const response = await get("/food/pantry?open=yes&x=1&x=2");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(getData).toHaveBeenCalledWith({
      params: {
        route: "food",
        locationSlugOrPersonalCareSubCategory: "pantry",
      },
      searchParams: { open: "yes", x: ["1", "2"] },
    });
  });

  it.each(["/about-us", "/food/not-a-subcategory", "/food/pantry/extra"])(
    "returns 404 for %s without searching",
    async (url) => {
      expect((await get(url)).status).toBe(404);
      expect(getData).not.toHaveBeenCalled();
    },
  );

  it("returns 502, without the details, when the search fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    getData.mockRejectedValue(new Error("secret detail"));

    const response = await get("/locations");

    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("secret");
    log.mockRestore();
  });
});
