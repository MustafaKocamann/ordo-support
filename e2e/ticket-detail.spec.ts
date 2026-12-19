import { expect, test } from "@playwright/test";

test("open a ticket, reply, add a note, change status and assignee; it all survives a refresh", async ({ page }) => {
  await page.goto("/tickets");
  // Work on a seeded ticket, so the ticket count other tests rely on stays the same.
  await page.getByLabel("Status").selectOption("New");
  const first = page.locator("table.tickets tbody tr").first();
  await expect(first).toBeVisible();
  const subject = (await first.locator("td:nth-child(2)").innerText()).trim();
  await first.locator("td:nth-child(2)").click();

  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  const convo = page.getByRole("list", { name: "Conversation" });
  await expect(convo).toContainText("Customer");
  await expect(page.getByText("Not yet").first()).toBeVisible();

  await page.getByLabel("Assignee").selectOption({ label: "Unassigned" });
  await expect(page.getByLabel("Assignee")).toHaveValue("");
  await page.getByLabel("Assignee").selectOption({ index: 1 });
  await expect(convo).toContainText("assigned the ticket to");

  await page.getByRole("tab", { name: "Internal note" }).click();
  await page.getByLabel("Internal note", { exact: true }).fill("Team only");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(convo.locator(".kind-note")).toContainText("Team only");
  // A note does not count as the first answer.
  await expect(page.locator("dd", { hasText: "Not yet" })).toHaveCount(2);

  await page.getByRole("tab", { name: "Reply" }).click();
  await page.getByLabel("Reply", { exact: true }).fill("We are looking into it");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(convo.locator(".kind-reply")).toContainText("We are looking into it");
  await expect(page.locator("dd", { hasText: "Not yet" })).toHaveCount(1);

  await page.getByLabel("Status").selectOption("Solved");
  await expect(convo).toContainText("changed the status from New to Solved");

  await page.reload();
  await expect(page.getByLabel("Status")).toHaveValue("Solved");
  await expect(convo).toContainText("We are looking into it");
  await expect(convo.locator(".kind-note")).toContainText("Team only");
});

test("the ticket page shows the SLA targets", async ({ page }) => {
  await page.goto("/tickets?sla=breached");
  await page.locator("table.tickets tbody tr").first().click();
  const sla = page.getByRole("region", { name: "SLA" });
  await expect(sla).toBeVisible();
  await expect(sla.locator(".sla-breached, .sla-missed")).not.toHaveCount(0);
});
