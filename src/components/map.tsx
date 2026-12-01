// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

"use client";

import { useFilters, useMapStore, useViewStore } from "@/lib/store";
import { APIProvider, Map, Marker, useMap } from "@vis.gl/react-google-maps";
import { useCookies } from "next-client-cookies";
import {
  ReadonlyURLSearchParams,
  usePathname,
  useRouter,
} from "next/navigation";
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  LOCATION_ROUTE,
  NEARBY_SORT_BY_VALUE,
  Position,
  SEARCH_PARAM,
  SORT_BY_QUERY_PARAM,
} from "./common";
import {
  GeoCoordinatesContext,
  GeoCoordinatesContextType,
} from "./geo-context";
import LocationStubMarker from "./location-stub-marker";
import { defaultZoom, mapStyles, myLocationIcon } from "./map-common";
import { MapLoadingAnimation } from "./map-loading-animation";
import { MapPin } from "./map-pins";
import { MobileTray } from "./mobile-tray";
import { getUrlWithNewFilterParameter } from "./navigation";
import { shouldAutoRedirectToNearby } from "./nearby-redirect";
import { useMapPins } from "./use-map-pins";

function isMobile(): boolean {
  return window.innerWidth < 768;
}

const MAX_NUM_LOCATIONS_TO_INCLUDE_IN_BOUNDS = 20;

const GOOGLE_MAPS_API_KEY = (
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY as string
).toString();

const centralPark: Position = {
  lat: 40.782539,
  lng: -73.965602,
};

function calculateDistanceInMiles(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusMiles = 3958.8; // Earth's radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = earthRadiusMiles * c;

  return distance;
}

function toRad(value: number): number {
  return (value * Math.PI) / 180;
}

interface MapPinWithDistance extends MapPin {
  distanceMiles: number;
}

// this exists because useMap hook must be inside of APIWrapper in order to work
function MapWrapper({
  locationStubs,
  pinsSearch,
  locationDetailSlug,
  locationDetailStub,
  locationSlugClickedOnMobile,
  locationStubClickedOnMobile,
  setLocationSlugClickedOnMobile,
}: {
  locationStubs?: MapPin[];
  /** The search that locationStubs belongs to. */
  pinsSearch: string | null;
  /** Known as soon as a location is clicked, which can be before locationDetailStub is. */
  locationDetailSlug?: string;
  locationDetailStub?: MapPin;
  locationSlugClickedOnMobile?: string;
  locationStubClickedOnMobile?: MapPin;
  setLocationSlugClickedOnMobile: (slug: string | undefined) => void;
}) {
  const pathname = usePathname();
  const cookies = useCookies();
  const cookieZoom = cookies.get("zoom");
  const cookieMapCenter = cookies.get("mapCenter");

  const { refreshUserPosition, userPosition } = useContext(
    GeoCoordinatesContext,
  ) as GeoCoordinatesContextType;

  const normalizedLocationDetailStub =
    locationStubClickedOnMobile || locationDetailStub;
  const normalizedLocationStubs =
    normalizedLocationDetailStub &&
    !locationStubs?.some(({ id }) => id === normalizedLocationDetailStub.id)
      ? [normalizedLocationDetailStub].concat(locationStubs ?? [])
      : locationStubs;

  const router = useRouter();
  const [zoom, setZoom] = useState<number>(
    locationSlugClickedOnMobile && cookieZoom
      ? parseInt(cookieZoom)
      : defaultZoom,
  );
  const [mapCenter, setMapCenter] = useState<Position>(
    locationSlugClickedOnMobile && cookieMapCenter
      ? (JSON.parse(cookieMapCenter) as Position)
      : locationDetailStub
        ? {
            lat: locationDetailStub.position.coordinates[1],
            lng: locationDetailStub.position.coordinates[0],
          }
        : centralPark,
  );
  const [lastImportantCenter, setLastImportantCenter] = useState<Position>();
  const [lastImportantZoom, setLastImportantZoom] = useState<number>();
  const activeLocationSlug = locationSlugClickedOnMobile || locationDetailSlug;
  const googleMap = useMap();
  const closFilters = useFilters((state) => state.close);
  const setDetailPanelLoading = useFilters(
    (state) => state.setDetailPanelLoading,
  );
  const setOpeningLocationSlug = useMapStore(
    (state) => state.setOpeningLocationSlug,
  );

  function getUserPositionOrCentralPark(): Position {
    if (!userPosition) return centralPark;

    const distanceInMiles = calculateDistanceInMiles(
      userPosition.lat,
      userPosition.lng,
      centralPark.lat,
      centralPark.lng,
    );

    return distanceInMiles > 26 ? centralPark : userPosition;
  }

  function centerTheMap(): void {
    const normalizedUserPosition = getUserPositionOrCentralPark();
    if (googleMap) {
      if (normalizedLocationDetailStub) {
        var bounds = new google.maps.LatLngBounds();
        bounds.extend(new google.maps.LatLng(normalizedUserPosition));
        bounds.extend(
          new google.maps.LatLng(
            normalizedLocationDetailStub.position.coordinates[1],
            normalizedLocationDetailStub.position.coordinates[0],
          ),
        );
        googleMap.fitBounds(bounds);
      } else {
        googleMap.panTo(normalizedUserPosition);
      }
    }
  }

  function handleClickOnLocationStubMarker(locationStub: MapPin) {
    closFilters();

    if (!isMobile()) {
      const destinationUrl = `/${LOCATION_ROUTE}/${locationStub.slug}`;
      setDetailPanelLoading(true);
      setOpeningLocationSlug(locationStub.slug);
      window.history.pushState(null, "", destinationUrl);
      router.push(destinationUrl);
    } else if (setLocationSlugClickedOnMobile) {
      setLocationSlugClickedOnMobile(locationStub.slug);
      setLastImportantCenter(mapCenter);
      setLastImportantZoom(zoom);

      googleMap?.panTo({
        lat: locationStub.position.coordinates[1],
        lng: locationStub.position.coordinates[0],
      });
    }
  }

  // The markers get a handler that never changes, so that they only re-render when their own pin
  // does. There can be thousands of them.
  const latestClickHandler = useRef(handleClickOnLocationStubMarker);
  useEffect(() => {
    latestClickHandler.current = handleClickOnLocationStubMarker;
  });
  const onMarkerClick = useCallback(
    (locationStub: MapPin) => latestClickHandler.current(locationStub),
    [],
  );

  const { showMapViewOnMobile } = useViewStore();

  useEffect(() => {
    cookies.set("zoom", JSON.stringify(zoom));
  }, [zoom]);

  useEffect(() => {
    cookies.set("mapCenter", JSON.stringify(mapCenter));
  }, [mapCenter]);

  // FIXME: we might not actually need this?
  useEffect(() => {
    if (showMapViewOnMobile && googleMap && !locationDetailSlug) {
      googleMap.setCenter(mapCenter);
      googleMap.setZoom(zoom);
    }
    // Opening or closing a location must not reset the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMapViewOnMobile, googleMap]);

  // Get the user's position on every page, not only when the map first loads. This also sends the
  // "geolocation" analytics event, which custom-analytics counts by the page's path.
  useEffect(() => {
    refreshUserPosition(() => {
      // if the SORT_BY_QUERY_PARAM is not set,
      // then by default route to nearby.
      // Read the URL now: the user may have moved on while waiting for their position.
      const currentPathname = window.location.pathname;
      const currentSearchParams = new URLSearchParams(window.location.search);
      if (
        shouldAutoRedirectToNearby({
          pathname: currentPathname,
          sortBy: currentSearchParams.get(SORT_BY_QUERY_PARAM),
          searchText: currentSearchParams.get(SEARCH_PARAM),
          isLocationDetail: false, // never a list page's path
        })
      ) {
        router.push(
          getUrlWithNewFilterParameter(
            currentPathname,
            new ReadonlyURLSearchParams(currentSearchParams),
            SORT_BY_QUERY_PARAM,
            NEARBY_SORT_BY_VALUE,
          ),
        );
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Move to a location once when it's opened. Its position can arrive after its slug does, if it
  // isn't one of the search's pins. Keep the zoom, and leave the view alone when it's closed.
  const lastCenteredSlug = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!locationDetailSlug) {
      lastCenteredSlug.current = undefined;
      return;
    }
    if (
      !googleMap ||
      !locationDetailStub ||
      lastCenteredSlug.current === locationDetailSlug
    ) {
      return;
    }
    lastCenteredSlug.current = locationDetailSlug;
    googleMap.panTo({
      lat: locationDetailStub.position.coordinates[1],
      lng: locationDetailStub.position.coordinates[0],
    });
  }, [googleMap, locationDetailSlug, locationDetailStub]);

  // when we get new locationStubs AND the user's location is set,
  // then pan/zoom the map to contain 25 locations
  // FIXME: do we want to set a maximum distance?
  // Only do it once for each search, so that coming back from a location keeps the view.
  const lastFit = useRef<string | undefined>(undefined);
  useEffect(() => {
    const normalizedUserPosition = getUserPositionOrCentralPark();

    if (locationDetailSlug || normalizedLocationDetailStub) return; // an open location should be the center

    const fit = JSON.stringify([
      pinsSearch,
      !!userPosition,
      showMapViewOnMobile,
    ]);
    if (lastFit.current === fit) return;

    if (locationStubs && locationStubs.length) {
      const pinsWithDistance: MapPinWithDistance[] = locationStubs
        .map((locationStub) => ({
          ...locationStub,
          distanceMiles: calculateDistanceInMiles(
            normalizedUserPosition.lat,
            normalizedUserPosition.lng,
            locationStub.position.coordinates[1],
            locationStub.position.coordinates[0],
          ),
        }))
        .sort((a, b) => a.distanceMiles - b.distanceMiles);
      const closestLocations = pinsWithDistance.slice(
        0,
        Math.min(
          pinsWithDistance.length,
          MAX_NUM_LOCATIONS_TO_INCLUDE_IN_BOUNDS,
        ),
      );

      if (googleMap) {
        var bounds = new google.maps.LatLngBounds();
        closestLocations.forEach(function (loc) {
          bounds.extend({
            lat: loc.position.coordinates[1],
            lng: loc.position.coordinates[0],
          });
        });
        bounds.extend({
          lat: normalizedUserPosition.lat,
          lng: normalizedUserPosition.lng,
        });
        googleMap.fitBounds(bounds, 2);
        lastFit.current = fit;
      }
    }
  }, [
    userPosition,
    locationStubs,
    googleMap,
    showMapViewOnMobile,
    normalizedLocationDetailStub,
    locationDetailSlug,
    pinsSearch,
  ]);

  return (
    <>
      <Map
        defaultZoom={zoom}
        minZoom={11}
        gestureHandling={"greedy"}
        streetViewControl={false}
        mapTypeControl={false}
        fullscreenControl={false}
        defaultCenter={mapCenter}
        styles={mapStyles}
      >
        <span>
          {normalizedLocationStubs
            ? normalizedLocationStubs.map((locationStub) => (
                <LocationStubMarker
                  locationStub={locationStub}
                  key={locationStub.id}
                  isActive={activeLocationSlug === locationStub.slug}
                  onClick={onMarkerClick}
                />
              ))
            : undefined}
        </span>
        {userPosition ? (
          <Marker
            position={userPosition}
            clickable={false}
            title="You are here!"
            icon={myLocationIcon}
          />
        ) : undefined}
      </Map>

      <div
        id="recenter-btn"
        onClick={centerTheMap}
        className="absolute top-2 right-2 z-[1] bg-white/95 flex items-center justify-center cursor-pointer w-9 h-9 rounded"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="19"
          height="19"
          viewBox="0 0 19 19"
          fill="none"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M18.0294 0.0566351L0.413683 7.84112C0.144651 7.96016 -0.0198463 8.23615 0.00343285 8.52942C0.026712 8.82269 0.232687 9.06927 0.517131 9.14438L7.12859 10.8845C7.6114 11.0114 7.98859 11.3883 8.11596 11.871L9.85611 18.4824C9.93099 18.767 10.1774 18.9732 10.4707 18.9967C10.764 19.0202 11.0402 18.8558 11.1594 18.5868L18.9402 0.971044C19.0552 0.709941 18.9985 0.404985 18.7971 0.202812C18.5957 0.000638069 18.291 -0.0573878 18.0294 0.0566351Z"
            fill="#5A87FF"
          />
        </svg>
      </div>
    </>
  );
}

function LocationsMapContent() {
  const {
    pins: locationStubs,
    pinsSearch,
    isLoading,
    locationSlug: locationDetailSlug,
  } = useMapPins();
  const openedLocationPin = useMapStore((state) => state.locationDetailPin);
  const locationDetailStub = locationDetailSlug
    ? (locationStubs?.find(({ slug }) => slug === locationDetailSlug) ??
      (openedLocationPin?.slug === locationDetailSlug
        ? openedLocationPin
        : undefined))
    : undefined;

  const cookies = useCookies();
  const cookieLocationSlugClickedOnMobile = cookies.get(
    "locationSlugClickedOnMobile",
  );

  const [locationSlugClickedOnMobile, setLocationSlugClickedOnMobile] =
    useState<string | undefined>(cookieLocationSlugClickedOnMobile);
  const [locationStubClickedOnMobile, setLocationStubClickedOnMobile] =
    useState<MapPin>();

  useEffect(() => {
    if (locationSlugClickedOnMobile) {
      if (
        cookies.get("locationSlugClickedOnMobile") !==
        locationSlugClickedOnMobile
      ) {
        cookies.set("locationSlugClickedOnMobile", locationSlugClickedOnMobile);
      }
    } else {
      cookies.remove("locationSlugClickedOnMobile");
    }
  }, [locationSlugClickedOnMobile]);

  useEffect(() => {
    if (!locationStubs) return; // still loading
    const newLocationStub = locationStubs
      .filter(
        (locationStub) => locationStub.slug === locationSlugClickedOnMobile,
      )
      .pop();
    setLocationStubClickedOnMobile(newLocationStub);
    if (!newLocationStub) {
      // clear all of the cookies
      cookies.remove("locationSlugClickedOnMobile");
      cookies.remove("zoom");
      cookies.remove("mapCenter");
    }
  }, [locationStubs, locationSlugClickedOnMobile]);

  function checkIfIsMobile(): void {
    if (!isMobile()) {
      setLocationSlugClickedOnMobile(undefined);
      cookies.remove("locationSlugClickedOnMobile");
    }
  }

  useEffect(() => {
    checkIfIsMobile();
    function resizeListener() {
      checkIfIsMobile();
    }
    window.addEventListener("resize", resizeListener);
    return () => {
      window.removeEventListener("resize", resizeListener);
    };
  }, []);

  return (
    <>
      <div id="map" className="w-full h-full">
        <MapWrapper
          locationStubs={locationStubs}
          pinsSearch={pinsSearch}
          locationDetailSlug={locationDetailSlug}
          locationDetailStub={locationDetailStub}
          locationStubClickedOnMobile={locationStubClickedOnMobile}
          setLocationSlugClickedOnMobile={setLocationSlugClickedOnMobile}
          locationSlugClickedOnMobile={locationSlugClickedOnMobile}
        />
      </div>
      {isLoading ? <MapLoadingAnimation /> : undefined}
      {locationStubClickedOnMobile ? (
        <MobileTray
          locationSlugClickedOnMobile={locationStubClickedOnMobile?.slug}
          setLocationSlugClickedOnMobile={setLocationSlugClickedOnMobile}
        />
      ) : undefined}
    </>
  );
}

/**
 * The map for the list and details pages. It's in their shared layout, so moving between them
 * changes the active pin without loading the map or its pins again.
 *
 * Every marker is updated whenever APIProvider renders. memo, and keeping the map's state below it,
 * stop that from happening each time a location is opened.
 */
const LocationsMap = memo(function LocationsMap() {
  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={["marker"]}>
      <LocationsMapContent />
    </APIProvider>
  );
});

export default LocationsMap;
