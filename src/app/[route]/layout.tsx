// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be f../../components/footerhe LICENSE file or at
// https://opensource.org/licenses/MIT.

import MapListToggleButton from "@/components/map-list-toggle-button";
import {
  COMPANY_ROUTES,
  CompanyRoute,
  LOCATION_ROUTE,
  RESOURCE_ROUTES,
} from "../../components/common";
import { Footer } from "../../components/footer";
import {
  LocationsNavbarCompanyRoutes,
  LocationsNavbarResourceRoutes,
} from "../../components/locations-navbar";
import { headers } from "next/headers";
import { notFound, unstable_rethrow } from "next/navigation";
import { MainComponent } from "@/components/main-component";
// import GTranslateWrapper from "@/components/gtranslate-wrapper";
import { GeoCoordinatesProvider } from "@/components/geo-context";
import GTProdGuardScript from "@/components/gt-prod-guard-script";
import { fetchLocationsDetailData } from "@/components/streetlives-api-service";
import { LOCATION_SLUG_HEADER } from "@/components/location-slug-header";

const SHOW_DONATION_BANNER = process.env.NEXT_PUBLIC_DONATION_BANNER === "true";

/**
 * Answers an old location slug with an HTTP 308. By the time the page looks its location up,
 * loading.tsx has already streamed a 200, and Next.js can only redirect with a <meta> refresh, which
 * search engines follow less reliably. React shares this request with the page's identical one.
 */
async function redirectIfOldLocationSlug() {
  const slug = (await headers()).get(LOCATION_SLUG_HEADER);
  if (!slug) {
    return;
  }
  try {
    await fetchLocationsDetailData(slug);
  } catch (e) {
    unstable_rethrow(e); // the redirect
    // The page handles missing locations and API errors.
  }
}

export default async function LocationsLayout(props: {
  sidePanel: React.ReactNode;
  staticPage: React.ReactNode;
  params: Promise<{ route: string }>;
}) {
  const params = await props.params;

  const { route } = params;

  if (route === LOCATION_ROUTE) {
    await redirectIfOldLocationSlug();
  }

  const { sidePanel, staticPage } = props;

  return (
    <>
      <GTProdGuardScript />
      {  /*   <GTranslateWrapper /> */}
      <span>
        {RESOURCE_ROUTES.includes(route) ? (
          <>
            <div className="h-[100vh] w-full">
              <GeoCoordinatesProvider>
                <MapListToggleButton />
                <div className="flex flex-col w-full h-full">
                  <div>
                    <LocationsNavbarResourceRoutes />
                  </div>
                  <MainComponent sidePanel={sidePanel} />
                </div>
              </GeoCoordinatesProvider>
            </div>
          </>
        ) : COMPANY_ROUTES.includes(route as CompanyRoute) ? (
          <>
            <LocationsNavbarCompanyRoutes />
            <div className={`${SHOW_DONATION_BANNER ? "pt-14 lg:pt-16" : ""}`}>
              {staticPage}
            </div>
            <Footer />
          </>
        ) : (
          notFound()
        )}
      </span>
    </>
  );
}
