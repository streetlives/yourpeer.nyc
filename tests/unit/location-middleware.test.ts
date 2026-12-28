// @vitest-environment node
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { LOCATION_SLUG_HEADER } from "@/components/location-slug-header";
import { config, middleware } from "@/middleware";

const matches = (url: string, headers?: Record<string, string>) =>
  unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, headers });

describe("middleware", () => {
  it("passes the slug in the URL, not one sent by the client", () => {
    const response = middleware(
      new NextRequest("http://localhost/locations/a-slug?utm_source=x", {
        headers: { [LOCATION_SLUG_HEADER]: "another-slug" },
      }),
    );

    expect(
      response.headers.get(`x-middleware-request-${LOCATION_SLUG_HEADER}`),
    ).toBe("a-slug");
  });

  it("runs only for full loads of a location page", () => {
    expect(matches("/locations/a-slug")).toBe(true);
    expect(matches("/locations/a-slug", { rsc: "1" })).toBe(false);
    expect(matches("/locations")).toBe(false);
    expect(matches("/food/pantry")).toBe(false);
  });

  it("stays on the Node.js runtime, without which the build fails", () => {
    expect(config.runtime).toBe("nodejs");
  });
});
