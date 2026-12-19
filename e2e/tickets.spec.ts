import { expect, test } from "@playwright/test";

test("lands on the ticket list with sample data", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/tickets$/);
  await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();
  await expect(page.getByText("150 tickets")).toBeVisible();
  await expect(page.locator("table.tickets tbody tr")).toHaveCount(25);
  for (const name of ["Tickets", "Knowledge base", "Dashboard"]) {
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name })).toBeVisible();
  }
});

test("search, filters and sorting narrow and order the list", async ({ page }) => {
  await page.goto("/tickets");
  await page.getByLabel("Search tickets").fill("kestrel");
  await expect(page.getByText(/^\d+ tickets?$/)).not.toHaveText("150 tickets");
  const orgs = page.locator("table.tickets tbody tr td:nth-child(4)");
  await expect(orgs.first()).toHaveText("Kestrel Freight");
  expect([...new Set(await orgs.allTextContents())]).toEqual(["Kestrel Freight"]);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Priority").selectOption("Urgent");
  await page.getByLabel("Status").selectOption("Solved");
  const rows = page.locator("table.tickets tbody tr");
  await expect(rows.first()).toBeVisible();
  await expect(rows.locator("td:nth-child(5)").filter({ hasNotText: /^Urgent$/ })).toHaveCount(0);
  await expect(rows.locator("td:nth-child(6)").filter({ hasNotText: /^Solved$/ })).toHaveCount(0);
  await expect(page.getByText("150 tickets")).toHaveCount(0);

  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("150 tickets")).toBeVisible();
  await page.getByRole("button", { name: /^Subject/ }).click();
  await expect(page).toHaveURL(/sort=subject&dir=asc/);
  const cells = page.locator("table.tickets tbody tr td:nth-child(2)");
  await expect(cells.first()).toHaveText(/^Appointment reminders/);
  const subjects = await cells.allTextContents();
  expect(subjects.map((s) => s.toLowerCase())).toEqual(subjects.map((s) => s.toLowerCase()).sort());
});

test("a new ticket is added and still there after a refresh", async ({ page }) => {
  await page.goto("/tickets");
  await expect(page.getByRole("button", { name: "New ticket" })).toBeEnabled();
  await page.getByRole("button", { name: "New ticket" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("select[name=contact]").selectOption({ label: "Priya Nair, Practice Manager" });
  await dialog.getByLabel("Subject").fill("Reception PC will not start");
  await dialog.getByLabel("Priority").selectOption("High");
  await dialog.getByLabel("Assignee").selectOption({ label: "Sofia Marin" });
  await dialog.getByLabel("Customer's message").fill("The front desk computer shows a black screen.");
  await dialog.getByRole("button", { name: "Add ticket" }).click();
  await expect(page.getByRole("status")).toContainText(/Ticket #\d+ added/);

  await page.reload();
  await page.getByLabel("Search tickets").fill("reception pc");
  const row = page.locator("table.tickets tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Priya Nair");
  await expect(row).toContainText("Northlight Dental");
  await expect(row).toContainText("Sofia Marin");
  await expect(row).toContainText("New");
  await row.click();
  await expect(page).toHaveURL(/\/tickets\/\d+$/);
});

test("a solved ticket can be rated on its satisfaction page", async ({ page, request }) => {
  const list = await (await request.get("/api/tickets?status=Solved&page_size=200")).json();
  const unrated = list.items.find((t: { rating: unknown }) => !t.rating);
  test.skip(!unrated, "every solved sample ticket is already rated");
  await page.goto(`/tickets/${unrated.id}`);
  await expect(page.getByText("Not rated yet")).toBeVisible();
  await page.getByRole("link", { name: new RegExp(`/satisfaction/${unrated.id}$`) }).click();
  await page.getByRole("radio", { name: /^5/ }).click();
  await page.getByLabel(/Comment/).fill("Sorted quickly, thank you");
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your feedback" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Thank you for your feedback" })).toBeVisible();
  await page.goto(`/tickets/${unrated.id}`);
  await expect(page.getByText("Sorted quickly, thank you")).toBeVisible();
  await page.goto("/tickets?status=Solved&sort=rating&dir=desc");
  await expect(page.getByRole("columnheader", { name: /Rating/ })).toBeVisible();
});

test("the list shows time left on each target and filters to breached tickets", async ({ page }) => {
  await page.goto("/tickets");
  const rows = page.locator("table.tickets tbody tr");
  await expect(rows.first().locator("td.sla-cell")).toHaveCount(2);
  await page.getByLabel("SLA").selectOption("Breached");
  await expect(page).toHaveURL(/sla=breached/);
  await expect(page.getByText("150 tickets")).toHaveCount(0);
  await expect(rows.first()).toBeVisible();
  // every row has at least one target that is overdue or was missed
  const flagged = rows.filter({ has: page.locator(".sla-breached, .sla-missed") });
  await expect(flagged).toHaveCount(await rows.count());
});

test("the ticket table fits its panel at 1440 px and the SLA badges are not cut off", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("table.tickets tbody tr").first()).toBeVisible();
  const overflow = await page.locator(".table-panel").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expect(page.locator(".brand-name")).toHaveText(/^Ordo\s*Support$/);
});
