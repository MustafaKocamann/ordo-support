import { expect, test } from "@playwright/test";

type SlaTicket = { id: number; priority: string; sla: { breached: boolean; due_soon: boolean } };
const rows = "table.tickets tbody tr";
const flaggedBadge = ".sla-breached, .sla-missed";

test("the list shows time left on each target and filters to breached tickets", async ({ page, request }) => {
  const all = await (await request.get("/api/tickets?page_size=200")).json();
  const breachedIds = all.items.filter((t: SlaTicket) => t.sla.breached).map((t: SlaTicket) => t.id);
  // The sample data has both breached and healthy tickets, so the filter has something to narrow.
  expect(breachedIds.length).toBeGreaterThan(0);
  expect(breachedIds.length).toBeLessThan(all.total);

  await page.goto("/tickets");
  const list = page.locator(rows);
  await expect(page.getByText(`${all.total} tickets`)).toBeVisible();
  await expect(list.first().locator("td.sla-cell")).toHaveCount(2);

  await page.getByLabel("SLA").selectOption("Breached");
  await expect(page).toHaveURL(/sla=breached/);
  await expect(page.getByText(`${breachedIds.length} tickets`)).toBeVisible();
  await expect(list.first()).toBeVisible();
  // Every row has at least one target that is overdue or was missed.
  await expect(list.filter({ hasNot: page.locator(flaggedBadge) })).toHaveCount(0);
  // And the rows are exactly the breached tickets, in the list's order.
  const shown = (await list.locator("td:first-child").allTextContents()).map((s) => Number(s.replace("#", "")));
  expect(shown.length).toBe(Math.min(25, breachedIds.length));
  for (const id of shown) expect(breachedIds).toContain(id);

  // The filter is in the URL, so the view survives a refresh and can be shared.
  await page.reload();
  await expect(page.getByLabel("SLA")).toHaveValue("breached");
  await expect(page.getByText(`${breachedIds.length} tickets`)).toBeVisible();

  // It combines with the other filters.
  await page.getByLabel("Priority").selectOption("Urgent");
  await expect(page).toHaveURL(/priority=Urgent/);
  const urgentBreached = all.items.filter((t: SlaTicket) => t.sla.breached && t.priority === "Urgent").length;
  await expect(page.getByText(new RegExp(`^${urgentBreached} tickets?$`))).toBeVisible();
  if (urgentBreached > 0) {
    await expect(list.locator("td:nth-child(5)").filter({ hasNotText: /^Urgent$/ })).toHaveCount(0);
    await expect(list.filter({ hasNot: page.locator(flaggedBadge) })).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByLabel("SLA")).toHaveValue("");
  await expect(page.getByText(`${all.total} tickets`)).toBeVisible();
});

test("the close-to-target filter shows only tickets near a target and none that are breached", async ({ page, request }) => {
  const soon = await (await request.get("/api/tickets?sla=due_soon&page_size=200")).json();
  test.skip(soon.total === 0, "no sample ticket is close to a target right now");
  expect(soon.items.every((t: SlaTicket) => t.sla.due_soon && !t.sla.breached)).toBe(true);

  await page.goto("/tickets");
  await page.getByLabel("SLA").selectOption("Close to a target");
  await expect(page).toHaveURL(/sla=due_soon/);
  await expect(page.getByText(new RegExp(`^${soon.total} tickets?$`))).toBeVisible();
  const list = page.locator(rows);
  await expect(list.first()).toBeVisible();
  await expect(list.filter({ has: page.locator(".sla-due-soon") })).toHaveCount(await list.count());
  await expect(list.locator(flaggedBadge)).toHaveCount(0);
});
