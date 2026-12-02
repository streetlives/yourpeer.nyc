import { expect, Page, test } from "@playwright/test";
import {
  clickMarker,
  getMainMap,
  installFakeGoogleMaps,
} from "../support/fake-google-maps";

const MIDTOWN = {
  path: "/locations/community-support-nyc-midtown",
  pin: "Downtown Community Center",
  position: { lat: 40.7484, lng: -73.9857 },
};
const BROOKLYN = {
  path: "/locations/brooklyn-housing-services-brooklyn",
  pin: "Brooklyn Shelter",
  position: { lat: 40.684, lng: -73.9776 },
};

/** Collects the path and query string of every request for pins. */
function recordPinRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (pathname.startsWith("/api/map-pins/")) {
      requests.push(pathname.replace("/api/map-pins", "") + search);
    }
  });
  return requests;
}

async function waitForPins(page: Page, count = 2) {
  await expect
    .poll(async () => (await getMainMap(page)).markers.length)
    .toBe(count);
}

async function activePins(page: Page): Promise<string[]> {
  return (await getMainMap(page)).markers
    .filter(({ isActive }) => isActive)
    .map(({ title }) => title);
}

async function pansTo(page: Page) {
  return (await getMainMap(page)).moves
    .filter(({ type }) => type === "panTo")
    .map(({ position }) => position);
}

async function countFits(page: Page): Promise<number> {
  return (await getMainMap(page)).moves.filter(
    ({ type }) => type === "fitBounds",
  ).length;
}

/** Makes a page's data wait until the returned function is called. */
async function holdPage(page: Page, path: string): Promise<() => void> {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${path}?*`, async (route) => {
    await held;
    await route.continue().catch(() => {}); // cancelled while waiting
  });
  return release;
}

function openFromList(page: Page, index = 0) {
  return page
    .locator("#locations > li")
    .nth(index)
    .getByRole("link", { name: "More Details" })
    .click();
}

test.beforeEach(async ({ page }) => {
  await installFakeGoogleMaps(page);
});

test("should keep the map and its pins when opening, switching and closing locations", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto("/locations");
  await waitForPins(page);
  expect(await activePins(page)).toEqual([]);
  expect(await countFits(page)).toBe(1);

  await openFromList(page);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();
  await expect(page).toHaveURL(MIDTOWN.path);
  await expect.poll(() => activePins(page)).toEqual([MIDTOWN.pin]);
  await expect.poll(() => pansTo(page)).toEqual([MIDTOWN.position]);

  await clickMarker(page, BROOKLYN.pin);
  await expect(page).toHaveURL(BROOKLYN.path);
  await expect.poll(() => activePins(page)).toEqual([BROOKLYN.pin]);
  await expect
    .poll(() => pansTo(page))
    .toEqual([MIDTOWN.position, BROOKLYN.position]);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();

  await page.locator("#details_back").click();
  await expect(page.locator("#locations")).toBeVisible();
  await expect.poll(() => activePins(page)).toEqual([]);

  // The same map and pins throughout, and closing the location left the view alone.
  expect((await getMainMap(page)).mapsCreated).toBe(1);
  expect(await countFits(page)).toBe(1);
  expect(await pansTo(page)).toHaveLength(2);
  expect(pinRequests).toEqual(["/locations"]);
});

test("should make the pin active before the location's details have loaded", async ({
  page,
}) => {
  await page.goto("/locations");
  await waitForPins(page);

  const letDetailsLoad = await holdPage(page, MIDTOWN.path);

  await clickMarker(page, MIDTOWN.pin);

  await expect.poll(() => activePins(page)).toEqual([MIDTOWN.pin]);
  await expect.poll(() => pansTo(page)).toEqual([MIDTOWN.position]);
  await expect(page.locator("#locationDetailsContainer")).toHaveCount(0);

  letDetailsLoad();
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();
});

test("should make the pin active straight away when opened from the list", async ({
  page,
}) => {
  await page.goto("/locations");
  await waitForPins(page);
  const letDetailsLoad = await holdPage(page, BROOKLYN.path);

  await openFromList(page, 1);

  await expect.poll(() => activePins(page)).toEqual([BROOKLYN.pin]);
  letDetailsLoad();
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();
  expect(await activePins(page)).toEqual([BROOKLYN.pin]);
});

test("should deselect the pin when going back before its details have loaded", async ({
  page,
}) => {
  await page.goto("/locations");
  await waitForPins(page);
  const letDetailsLoad = await holdPage(page, MIDTOWN.path);
  await clickMarker(page, MIDTOWN.pin);
  await expect.poll(() => activePins(page)).toEqual([MIDTOWN.pin]);

  await page.goBack();

  await expect(page).toHaveURL("/locations");
  await expect.poll(() => activePins(page)).toEqual([]);
  letDetailsLoad();
});

test("should only update the pins that change when a location is opened", async ({
  page,
}) => {
  await page.goto("/locations");
  await waitForPins(page);
  const updatesTo = async (title: string) =>
    (await getMainMap(page)).markers.find((marker) => marker.title === title)!
      .updates;

  // Markers are updated a few times as the map starts. Wait for that to stop.
  let before = -1;
  await expect(async () => {
    before = await updatesTo(BROOKLYN.pin);
    await page.waitForTimeout(500);
    expect(await updatesTo(BROOKLYN.pin)).toBe(before);
  }).toPass();

  await clickMarker(page, MIDTOWN.pin);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();

  expect(await activePins(page)).toEqual([MIDTOWN.pin]);
  expect(await updatesTo(BROOKLYN.pin)).toBe(before);
});

test("should keep the map when going back with the browser's button", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto("/locations");
  await waitForPins(page);
  await openFromList(page);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();

  await page.goBack();

  await expect(page).toHaveURL("/locations");
  await expect.poll(() => activePins(page)).toEqual([]);
  expect((await getMainMap(page)).mapsCreated).toBe(1);
  expect(pinRequests).toEqual(["/locations"]);
});

test("should reuse a category's pins for a location opened from it", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto("/food");
  await waitForPins(page);

  await openFromList(page);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();
  await waitForPins(page);
  await expect.poll(() => activePins(page)).toEqual([MIDTOWN.pin]);

  await page.locator("#details_back").click();
  await expect(page).toHaveURL("/food");
  await waitForPins(page);

  expect(pinRequests).toEqual(["/food"]);
});

test("should keep the old pins until a new search's have loaded", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto("/locations");
  await waitForPins(page);

  // The mock API delays this search's pins by 8 seconds.
  await page.locator("#search_input").fill("slow-map");
  await page.locator("#search_input").press("Enter");

  await expect(page).toHaveURL(/search=slow-map/);
  await expect(page.locator("#map_container .dot-pulse")).toBeVisible();
  expect((await getMainMap(page)).markers).toHaveLength(2);
  expect(await countFits(page)).toBe(1);

  await expect(page.locator("#map_container .dot-pulse")).toHaveCount(0, {
    timeout: 15_000,
  });
  await expect.poll(() => countFits(page)).toBe(2);
  expect((await getMainMap(page)).mapsCreated).toBe(1);
  expect(pinRequests).toEqual(["/locations", "/locations?search=slow-map"]);
});

test("should show a location opened directly, then fit the map to the list", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto(MIDTOWN.path);

  await waitForPins(page, 1);
  expect(await activePins(page)).toEqual([MIDTOWN.pin]);
  await expect.poll(() => pansTo(page)).toEqual([MIDTOWN.position]);
  expect(pinRequests).toEqual([]);

  await page.locator("#details_back").click();

  await waitForPins(page);
  expect(await activePins(page)).toEqual([]);
  await expect.poll(() => countFits(page)).toBe(1);
  expect(pinRequests).toEqual(["/locations"]);
});

test("should load the last search's pins when a location is refreshed", async ({
  page,
}) => {
  const pinRequests = recordPinRequests(page);
  await page.goto("/food?open=yes");
  await waitForPins(page);
  await openFromList(page);
  await expect(page.locator("#locationDetailsContainer")).toBeVisible();

  await page.reload();

  await waitForPins(page);
  expect(await activePins(page)).toEqual([MIDTOWN.pin]);
  expect(pinRequests).toEqual(["/food?open=yes", "/food?open=yes"]);
});

test.describe("with the user's position", () => {
  test.use({
    geolocation: { latitude: 40.75, longitude: -73.98 },
    permissions: ["geolocation"],
  });

  test("should record a geolocation event on every page and still default to nearby", async ({
    page,
  }) => {
    // Once yourpeer's Google Translate script has loaded, Google Chrome on x86 Linux (as in CI)
    // stops answering geolocation requests after the first. main does the same.
    await page.route(/translate\.google(apis)?\.com/, (route) => route.abort());
    // custom-analytics counts these events by path, so each location needs its own.
    const eventPaths: string[] = [];
    await page.route("**/geocode/analytics/all?*", async (route) => {
      eventPaths.push(new URL(page.url()).pathname);
      await route.fulfill({ json: { districts: {} } });
    });

    await page.goto(MIDTOWN.path);
    await expect.poll(() => eventPaths).toEqual([MIDTOWN.path]);

    // The position can arrive while the page is still streaming, which briefly leaves a hidden
    // copy of the panel outside #left_panel.
    await page.locator("#left_panel #details_back").click();
    await expect(page).toHaveURL("/locations?sortBy=nearby");
    await expect(page.locator("#left_panel #locations")).toBeVisible();

    await waitForPins(page, 3); // and the user's position
    await clickMarker(page, BROOKLYN.pin);
    await expect(page.locator("#locationDetailsContainer")).toBeVisible();
    await expect
      .poll(() => eventPaths)
      .toEqual([MIDTOWN.path, "/locations", BROOKLYN.path]);
    expect((await getMainMap(page)).mapsCreated).toBe(1);
  });
});

test.describe("on mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("should return to the same map and tray after opening a location", async ({
    page,
  }) => {
    const pinRequests = recordPinRequests(page);
    await page.goto("/locations");
    await page.getByRole("button", { name: "View map" }).click();
    await waitForPins(page);

    await clickMarker(page, BROOKLYN.pin);
    const tray = page.locator("#mobile_tray");
    await expect(tray).toBeVisible();
    expect(await activePins(page)).toEqual([BROOKLYN.pin]);
    const fits = await countFits(page);

    await tray.getByRole("link", { name: "More Details" }).click();
    await expect(page.locator("#locationDetailsContainer")).toBeVisible();
    await page.locator("#details_back").click();

    await expect(tray).toBeVisible();
    expect(await activePins(page)).toEqual([BROOKLYN.pin]);
    expect(await countFits(page)).toBe(fits);
    expect((await getMainMap(page)).mapsCreated).toBe(1);
    expect(pinRequests).toEqual(["/locations"]);
  });

  test("should restore the selected pin's tray after a refresh", async ({
    page,
  }) => {
    await page.goto("/locations");
    await page.getByRole("button", { name: "View map" }).click();
    await waitForPins(page);
    await clickMarker(page, BROOKLYN.pin);
    await expect(page.locator("#mobile_tray")).toBeVisible();

    await page.reload();

    await expect(page.locator("#mobile_tray")).toBeVisible();
    await expect.poll(() => activePins(page)).toEqual([BROOKLYN.pin]);
  });
});
