import test from "@playwright/test";

test("should render location detail page for a known slug", async ({
  page,
}) => {
  await page.goto("/locations/community-support-nyc-midtown");

  await test
    .expect(page.getByRole("heading", { name: "Community Support NYC" }))
    .toBeVisible();
});

test("should redirect to the new slug when an old slug has moved", async ({
  page,
}) => {
  // old-community-support-nyc-midtown is configured in SLUG_REDIRECTS inside mock-server.ts
  // The app calls /location-slug-redirects/:slug and follows the returned slug.
  await page.goto("/locations/old-community-support-nyc-midtown");

  await test.expect(page).toHaveURL("/locations/community-support-nyc-midtown");
});

test("should answer an old slug with an HTTP 308, not a page that redirects", async ({
  request,
}) => {
  const response = await request.get(
    "/locations/old-community-support-nyc-midtown",
    { maxRedirects: 0 },
  );

  test.expect(response.status()).toBe(308);
  test
    .expect(response.headers()["location"])
    .toBe("/locations/community-support-nyc-midtown");
  // Slugs can change back, so browsers must not remember the redirect.
  test.expect(response.headers()["cache-control"]).toContain("no-store");
});

test("should not redirect a location to itself when the API fails", async ({
  request,
}) => {
  const response = await request.get("/locations/failing-location", {
    maxRedirects: 0,
  });

  test.expect(response.headers()["location"]).toBeUndefined();
  test.expect(await response.text()).not.toContain("__next-page-redirect");
});

test("should render 404 page for a slug that does not exist", async ({
  page,
}) => {
  await page.goto("/locations/this-slug-does-not-exist");

  await test.expect(page.getByRole("heading", { name: "Oops!" })).toBeVisible();
});
