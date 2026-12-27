// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/robots.txt/route";

describe("GET /robots.txt", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gives the sitemap's full URL in production", async () => {
    vi.stubEnv("IS_PROD", "1");

    expect((await GET().text()).split("\n")).toEqual([
      "User-agent: *",
      "Allow: /",
      "Sitemap: https://yourpeer.nyc/sitemap.xml",
    ]);
  });

  it("blocks crawlers elsewhere", async () => {
    expect(await GET().text()).toBe("User-agent: *\nDisallow: /");
  });
});
