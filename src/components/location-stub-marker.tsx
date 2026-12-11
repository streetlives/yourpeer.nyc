import { Marker } from "@vis.gl/react-google-maps";
import { memo } from "react";
import { activeMarkerIcon } from "./map-common";
import { MapPin } from "./map-pins";

function LocationStubMarker({
  locationStub,
  isActive = false,
  onClick,
}: {
  locationStub: MapPin;
  isActive?: boolean;
  onClick?: (locationStub: MapPin) => void;
}) {
  return (
    <Marker
      position={{
        lat: locationStub.position.coordinates[1],
        lng: locationStub.position.coordinates[0],
      }}
      clickable={true}
      onClick={() => {
        if (!isActive) onClick?.(locationStub);
      }}
      title={locationStub.name}
      icon={
        isActive
          ? activeMarkerIcon
          : locationStub.closed
            ? {
                url: "/img/icons/closed-pin.png",
                scaledSize: new window.google.maps.Size(25, 32),
              }
            : {
                url: "/img/icons/pin.avif",
                scaledSize: new window.google.maps.Size(25, 32),
              }
      }
    />
  );
}

// Every marker that re-renders is also updated in Google Maps, so skip the ones whose pin hasn't
// changed.
export default memo(LocationStubMarker);
