import { expect, test } from "@playwright/test";

test("should open the location detail panel when clicking More Details", async ({
  page,
}) => {
  await page.goto("/locations");

  await page.locator("#locations").waitFor();

  const firstItem = page.locator("#locations > li").first();
  const locationName = await firstItem.locator(".location_name").textContent();
  const detailLink = firstItem.getByRole("link", { name: "More Details" });
  const expectedSlug = await detailLink.getAttribute("href");

  await detailLink.click();

  await expect(page).toHaveURL(expectedSlug!);
  await expect(page.locator(".details-screen")).toBeVisible();
  await expect(page.locator("#location_name")).toHaveText(locationName!);
  await expect(page.locator("#details_back")).toBeVisible();
});

test("should close the location detail panel when clicking the back button", async ({
  page,
}) => {
  await page.goto("/locations");

  await page.locator("#locations").waitFor();
  await page
    .locator("#locations > li")
    .first()
    .getByRole("link", { name: "More Details" })
    .click();

  await expect(page.locator(".details-screen")).toBeVisible();

  await page.locator("#details_back").click();

  await expect(page.locator(".details-screen")).not.toBeVisible();
  await expect(page).toHaveURL("/locations");
  await expect(page.locator("#locations")).toBeVisible();
});

test("should show the location details while the map is still loading", async ({
  page,
  baseURL,
}) => {
  await page.goto("/locations");
  await page.locator("#locations").waitFor();
  await page.locator("#map").waitFor();

  const detailLink = page
    .locator("#locations > li")
    .first()
    .getByRole("link", { name: "More Details" });

  // Compile the details page first, so the dev server's compile time isn't measured below.
  await page.request.get((await detailLink.getAttribute("href"))!);

  // The details page reloads the pins of the last search. The mock API delays the map request
  // for this one by 8 seconds, longer than the assertions below wait.
  await page.context().addCookies([
    {
      name: "last-set-params",
      value: encodeURIComponent(
        JSON.stringify({
          params: { route: "locations" },
          searchParams: { search: "slow-map" },
        }),
      ),
      url: baseURL,
    },
  ]);

  await detailLink.click();

  await expect(page.locator("#locationDetailsContainer")).toBeVisible();
  await expect(page.locator("#map_container .dot-pulse")).toBeVisible();

  await expect(page.locator("#map")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#map_container .dot-pulse")).toHaveCount(0);
});
