import { MapLoadingAnimation } from "@/components/map-loading-animation";

// Without its own loading state, the map slot holds up client-side navigation: React keeps the
// current page on screen until the new map is ready, so the side panel waits for it too.
export default function Loading() {
  return <MapLoadingAnimation />;
}
