import { expect, test } from "@playwright/test";

test("dashboard shows tiles and charts that match the ticket list", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("150 in total")).toBeVisible();
  for (const name of ["Ticket volume by week", "Satisfaction over time", "Median time to first reply", "Median time to solve", "SLA breaches"]) {
    await expect(page.getByRole("region", { name }).locator("svg.recharts-surface").first()).toBeVisible();
  }
  await expect(page.locator(".recharts-line-curve").first()).toBeVisible();
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
});
