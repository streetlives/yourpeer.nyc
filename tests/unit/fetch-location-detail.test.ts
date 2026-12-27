// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/auth", () => ({ getAuthToken: vi.fn() }));

import {
  Error404Response,
  Error5XXResponse,
  fetchLocationsDetailData,
} from "@/components/streetlives-api-service";

const fetchMock = vi.fn<(url: string) => Promise<Response>>();

/** Answers each API path with the given status and body. */
function api(responses: Record<string, [number, unknown]>) {
  fetchMock.mockImplementation(async (url) => {
    const path = Object.keys(responses).find((p) => url.endsWith(p));
    if (!path) throw new Error(`Unexpected request: ${url}`);
    const [status, body] = responses[path];
    return new Response(JSON.stringify(body), { status });
  });
}

describe("fetchLocationsDetailData", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns a current location without looking for a redirect", async () => {
    api({ "/locations-by-slug/current": [200, { id: "1" }] });

    await expect(fetchLocationsDetailData("current")).resolves.toEqual({
      id: "1",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("permanently redirects an old slug", async () => {
    api({
      "/locations-by-slug/old": [404, {}],
      "/location-slug-redirects/old": [200, { slug: "new" }],
    });

    await expect(fetchLocationsDetailData("old")).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/locations\/new;308;/),
    });
  });

  it("reports an unknown slug as missing", async () => {
    api({
      "/locations-by-slug/unknown": [404, {}],
      "/location-slug-redirects/unknown": [404, { error: "not found" }],
    });

    await expect(fetchLocationsDetailData("unknown")).rejects.toBeInstanceOf(
      Error404Response,
    );
  });

  it("does not redirect when the API fails, as the slug may be current", async () => {
    api({
      "/locations-by-slug/reclaimed": [500, {}],
      "/location-slug-redirects/reclaimed": [200, { slug: "reclaimed" }],
    });

    await expect(fetchLocationsDetailData("reclaimed")).rejects.toBeInstanceOf(
      Error5XXResponse,
    );
  });

  it("never redirects a slug to itself", async () => {
    api({
      "/locations-by-slug/same": [404, {}],
      "/location-slug-redirects/same": [200, { slug: "same" }],
    });

    await expect(fetchLocationsDetailData("same")).rejects.toBeInstanceOf(
      Error404Response,
    );
  });

  it("reports an error, not a missing location, when the redirect lookup fails", async () => {
    api({
      "/locations-by-slug/old": [404, {}],
      "/location-slug-redirects/old": [500, {}],
    });

    await expect(fetchLocationsDetailData("old")).rejects.toBeInstanceOf(
      Error5XXResponse,
    );
  });
});
