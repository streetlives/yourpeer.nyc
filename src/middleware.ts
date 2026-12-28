// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import { NextRequest, NextResponse } from "next/server";
import { LOCATION_SLUG_HEADER } from "@/components/location-slug-header";

/**
 * Tells the layout which location a full page load is for. Layouts above the dynamic segment don't
 * get its param, and only the layout can still answer an old slug with an HTTP redirect: see
 * src/app/[route]/layout.tsx.
 */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(LOCATION_SLUG_HEADER, request.nextUrl.pathname.split("/")[2]);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // On the default Edge runtime the build fails: it would also compile instrumentation.ts for Edge,
  // where undici can't be bundled.
  runtime: "nodejs",
  matcher: [
    {
      source: "/locations/:slug",
      // Client-side navigations keep their instant loading state. The page redirects those itself.
      missing: [{ type: "header", key: "rsc" }],
    },
  ],
};
