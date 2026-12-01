// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import {
  getParsedSubCategory,
  RESOURCE_ROUTES,
  SearchParams,
  SubRouteParams,
} from "@/components/common";
import { getMapContainerData } from "@/components/map-container-component";
import { toMapPin } from "@/components/map-pins";
import { Error404Response } from "@/components/streetlives-api-service";
import { NextRequest } from "next/server";

const NO_STORE = { "Cache-Control": "no-store" };

function notFound() {
  return Response.json(
    { error: "Not found" },
    { status: 404, headers: NO_STORE },
  );
}

/**
 * The pins for a list page, at the same path and query string as the page itself, e.g.
 * /api/map-pins/food/soup-kitchens?open=yes. It runs on the server because the locations API needs
 * credentials the browser must not have.
 */
export async function GET(
  request: NextRequest,
  props: { params: Promise<{ path: string[] }> },
) {
  const [route, subCategory, ...rest] = (await props.params).path;
  if (!RESOURCE_ROUTES.includes(route) || rest.length) {
    return notFound();
  }
  const params = {
    route,
    locationSlugOrPersonalCareSubCategory: subCategory,
  } as SubRouteParams;

  // The shape Next.js gives pages: a repeated parameter becomes an array.
  const searchParams: SearchParams = {};
  for (const key of new Set(request.nextUrl.searchParams.keys())) {
    const values = request.nextUrl.searchParams.getAll(key);
    searchParams[key] = values.length > 1 ? values : values[0];
  }

  try {
    getParsedSubCategory(params); // validate
    const locations = await getMapContainerData({ searchParams, params });
    return Response.json(locations.map(toMapPin), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof Error404Response) {
      return notFound();
    }
    console.error("Error loading the map pins", e);
    return Response.json(
      { error: "Failed to load the map pins" },
      { status: 502, headers: NO_STORE },
    );
  }
}
