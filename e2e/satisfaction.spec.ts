import { expect, type Page, test } from "@playwright/test";

// The satisfaction flow end to end: the team solves a ticket, opens the link the ticket shows,
// rates the answer as the customer would, and the rating is then on the ticket and in the list.
// It works on a seeded "Open" ticket, so the ticket count other tests rely on stays the same.

async function openAnOpenTicket(page: Page) {
  await page.goto("/tickets?status=Open");
  const first = page.locator("table.tickets tbody tr").first();
  await expect(first).toBeVisible();
  const subject = (await first.locator("td:nth-child(2)").innerText()).trim();
  await first.click();
  await expect(page).toHaveURL(/\/tickets\/\d+$/);
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  return { id, subject };
}

test("solve a ticket, rate it from its satisfaction link, and see the rating on the ticket and in the list", async ({ page }) => {
  const { id, subject } = await openAnOpenTicket(page);
  const csat = page.getByRole("region", { name: "Customer satisfaction" });
  await expect(csat).toContainText("The customer can rate the answer once the ticket is solved.");

  // Before the ticket is solved, the customer's page says it is still open and offers no form.
  await page.goto(`/satisfaction/${id}`);
  await expect(page.getByRole("heading", { name: "This ticket is still open" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send rating" })).toHaveCount(0);

  // Solve it: the ticket now shows the link to send to the customer.
  await page.goto(`/tickets/${id}`);
  await page.getByLabel("Status").selectOption("Solved");
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText("changed the status from Open to Solved");
  await expect(csat).toContainText("Not rated yet");
  const link = csat.getByRole("link", { name: new RegExp(`/satisfaction/${id}$`) });
  await expect(link).toBeVisible();
  await link.click();

  // The customer's page: a rating is required, the comment is optional.
  await expect(page).toHaveURL(new RegExp(`/satisfaction/${id}$`));
  await expect(page.getByRole("heading", { name: "How did we do?" })).toBeVisible();
  await expect(page.getByText(`“${subject}” has been solved`)).toBeVisible();
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByRole("alert")).toHaveText("Choose a rating from 1 to 5.");
  await page.getByRole("radio", { name: /^4/ }).click();
  await expect(page.getByRole("radio", { name: /^4/ })).toHaveAttribute("aria-checked", "true");
  await page.getByLabel(/Comment/).fill("Quick and clear, thanks");
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your feedback" })).toBeVisible();
  await expect(page.getByText("4 / 5")).toBeVisible();

  // The link can't be used to rate twice, not even after a refresh.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Thank you for your feedback" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send rating" })).toHaveCount(0);

  // The rating and comment show on the ticket…
  await page.goto(`/tickets/${id}`);
  await expect(csat).toContainText("4 / 5");
  await expect(csat).toContainText("Quick and clear, thanks");
  await expect(csat.getByRole("link")).toHaveCount(0);

  // …and in the ticket list.
  await page.goto(`/tickets?status=Solved&sort=rating&dir=desc`);
  await page.getByLabel("Search tickets").fill(subject);
  const row = page.locator("table.tickets tbody tr", { has: page.locator("td:first-child", { hasText: new RegExp(`^#${id}$`) }) });
  await expect(row).toHaveCount(1);
  await expect(row.locator("td:nth-child(9)")).toHaveText("4 / 5");
  await expect(row.locator("td:nth-child(9)")).toHaveAttribute("title", "Quick and clear, thanks");
});

test("a ticket that is reopened and solved again can be rated again", async ({ page, request }) => {
  const { id } = await openAnOpenTicket(page);
  // Set up the first solve and rating through the API; the UI flow is covered above.
  expect((await request.patch(`/api/tickets/${id}`, { data: { status: "Solved" } })).ok()).toBe(true);
  expect((await request.post(`/api/tickets/${id}/satisfaction`, { data: { score: 2, comment: "Took too long" } })).status()).toBe(201);
  // A second rating for the same solve is refused.
  expect((await request.post(`/api/tickets/${id}/satisfaction`, { data: { score: 5 } })).status()).toBe(409);

  await page.reload();
  const csat = page.getByRole("region", { name: "Customer satisfaction" });
  await expect(csat).toContainText("2 / 5");

  // Reopen: the old rating no longer counts, and the customer has to wait for the new answer.
  await page.getByLabel("Status").selectOption("Open");
  await expect(csat).toContainText("The customer can rate the answer once the ticket is solved.");
  await page.getByLabel("Status").selectOption("Solved");
  await expect(csat).toContainText("Not rated yet");

  await csat.getByRole("link", { name: new RegExp(`/satisfaction/${id}$`) }).click();
  await page.getByRole("radio", { name: /^5/ }).click();
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("5 / 5")).toBeVisible();
  await page.goto(`/tickets/${id}`);
  await expect(csat).toContainText("5 / 5");
  await expect(csat).toContainText("No comment.");
});
