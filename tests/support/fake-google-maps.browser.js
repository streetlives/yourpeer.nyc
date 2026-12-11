// Runs in the page, see fake-google-maps.ts. It's plain JavaScript because compiled code can call
// helper functions that don't exist there.
(() => {
  const state = { maps: [], markers: [] };

  class LatLng {
    constructor(latOrPosition, lng) {
      this.position =
        typeof latOrPosition === "number"
          ? { lat: latOrPosition, lng }
          : latOrPosition;
    }
    toJSON() {
      return this.position;
    }
  }

  class FakeMap {
    constructor(div, options) {
      this.div = div;
      this.center = options.center;
      this.zoom = options.zoom;
      this.moves = [];
      // The details page has a small map of its own, for phones. Only record the main one.
      if (div.closest("#map")) state.maps.push(this);
    }
    getDiv() {
      return this.div;
    }
    getCenter() {
      return new LatLng(this.center);
    }
    getZoom() {
      return this.zoom;
    }
    getHeading() {
      return 0;
    }
    getTilt() {
      return 0;
    }
    getBounds() {}
    setOptions() {}
    moveCamera() {}
    addListener() {
      return { remove() {} };
    }
    setZoom(zoom) {
      this.zoom = zoom;
    }
    setCenter(position) {
      this.moves.push({ type: "setCenter", position });
    }
    panTo(position) {
      this.moves.push({ type: "panTo", position });
    }
    fitBounds() {
      this.moves.push({ type: "fitBounds" });
    }
  }

  class Marker {
    constructor(options) {
      this.options = options;
      this.map = null;
      this.updates = 0;
      this.listeners = {};
      state.markers.push(this);
    }
    setMap(map) {
      this.map = map;
    }
    setOptions(options) {
      this.options = options;
      this.updates++;
    }
    setPosition() {}
    setDraggable() {}
  }

  const maps = {
    Map: FakeMap,
    Marker,
    LatLng,
    LatLngBounds: class {
      extend() {}
    },
    Size: class {},
    Geocoder: class {
      geocode() {}
    },
    ControlPosition: {},
    Settings: { getInstance: () => ({}) },
    event: {
      addListener(target, name, handler) {
        if (target.listeners) target.listeners[name] = handler;
        return { remove() {} };
      },
      clearInstanceListeners(target) {
        if (target.listeners) target.listeners = {};
      },
    },
    importLibrary: async () => maps,
  };

  window.google = { maps };
  window.fakeGoogleMaps = state;
})();
