import { expect, test } from "@playwright/test";

// tests/fixtures/location-detail-with-closures.json: a food pantry open Mon
// and Wed 9 AM–5 PM, closed every December 25 (Christmas) and the 3rd
// Wednesday of every month, as GoGetta saves them.
test.beforeEach(async ({ page }) => {
  // Thursday, December 10, 2026, noon in New York.
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00-05:00"));
  await page.goto("/locations/closures-test-location");
});

test("describes closures that repeat with the hours", async ({ page }) => {
  await expect(
    page.getByText(
      "Closed every December 25 (Christmas) and the 3rd Wednesday of every month",
    ),
  ).toBeVisible();
});

test("shows closures on the calendar", async ({ page }) => {
  await page.getByRole("button", { name: "See calendar" }).click();

  // The 3rd Wednesday is closed; the 2nd and 4th are open.
  await expect(
    page.getByRole("button", {
      name: "Wednesday, December 16: Closed (the 3rd Wednesday of every month)",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Wednesday, December 23: 9 AM–5 PM" }),
  ).toBeVisible();

  // Christmas falls on a Friday, already closed, and is still marked.
  const christmas = page.getByRole("button", {
    name: "Friday, December 25: Closed (Christmas)",
  });
  await expect(christmas).toBeVisible();
  await christmas.click();
  await expect(page.getByText("Closed (Christmas)").last()).toBeVisible();
});
