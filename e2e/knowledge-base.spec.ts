import { expect, test } from "@playwright/test";

test("browse, search, write and edit articles", async ({ page }) => {
  await page.goto("/knowledge-base");
  await expect(page.getByRole("heading", { name: "Knowledge base" })).toBeVisible();
  await expect(page.locator("a.article-card").first()).toBeVisible();
  const all = await page.locator("a.article-card").count();
  expect(all).toBeGreaterThanOrEqual(10);

  await page.getByLabel("Search articles").fill("zzzznothing");
  await expect(page.getByText("No articles match.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("a.article-card")).toHaveCount(all);

  await page.getByRole("button", { name: "New article" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Resetting the front desk printer");
  await dialog.getByLabel("Category").fill("Hardware");
  await dialog.getByLabel("Article").fill("Switch it off, wait ten seconds, switch it on.");
  await dialog.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByRole("heading", { name: "Resetting the front desk printer" })).toBeVisible();
  await expect(page.getByText("No tickets are linked to this article yet.")).toBeVisible();

  await page.getByRole("button", { name: "Edit article" }).click();
  await page.getByRole("dialog").getByLabel("Article").fill("Switch it off, wait thirty seconds, switch it on.");
  await page.getByRole("dialog").getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("wait thirty seconds")).toBeVisible();

  await page.reload();
  await expect(page.getByText("wait thirty seconds")).toBeVisible();
  await page.goto("/knowledge-base?q=front desk printer");
  await expect(page.locator("a.article-card")).toHaveCount(1);
});

test("an article shows the tickets linked to it", async ({ page }) => {
  await page.goto("/knowledge-base");
  await page.locator("a.article-card", { hasText: /[1-9]\d* tickets?$/ }).first().click();
  await expect(page.getByRole("heading", { name: "Linked tickets" })).toBeVisible();
  await expect(page.locator(".linked-tickets li").first()).toBeVisible();
});

test("link an article from a ticket and see the ticket on the article", async ({ page }) => {
  await page.goto("/tickets/1001");
  const panel = page.getByRole("region", { name: "Knowledge base articles" });
  await panel.getByRole("button", { name: "Link an article" }).click();
  await panel.getByLabel("Search articles").fill("zzzznothing");
  await expect(panel.getByText("No articles match.")).toBeVisible();
  await panel.getByLabel("Search articles").fill("");
  const first = panel.locator(".picker-list li").first();
  const title = (await first.locator("a").innerText()).trim();
  await first.getByRole("button", { name: /^Link / }).click();
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByRole("link", { name: title })).toBeVisible();

  await page.reload();
  await panel.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: "Linked tickets" })).toBeVisible();
  await expect(page.locator(".linked-tickets li", { hasText: "#1001" })).toBeVisible();
});
