import { expect, test } from "@playwright/test";

test("from signing in to a ticket, and back again", async ({ page, request }) => {
  await page.goto("/");
  await page.getByLabel("Email").fill("asha@example.com");
  await page.getByLabel("Password", { exact: true }).fill("any password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/in/);

  // The last day listed is always far enough away to cancel.
  const { days } = await (await request.get("/api/cities/bengaluru")).json();
  await page.goto(`/in/bengaluru?day=${days.at(-1)}`);
  await page.locator('a[href^="/show/"]').first().click();
  await page.waitForURL(/\/show\/\d+/);
  const show = page.url().match(/show\/(\d+)/)![1];
  const taken = async () => (await (await request.get(`/api/shows/${show}/seats`)).json()).taken as string[];
  const before = await taken();

  await page.getByLabel("Seats together").selectOption("2");
  await page.getByRole("button", { name: "Find the best seats" }).click();
  const yours = page.getByRole("region", { name: "Your seats" });
  await expect(yours.getByRole("listitem")).toHaveCount(2);
  const seats = (await yours.getByRole("button", { name: /^Give up/ }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")!.slice(8)))).sort();

  await yours.getByRole("button", { name: "Hold for 5 minutes" }).click();
  await yours.getByRole("button", { name: /^Pay ₹/ }).click();
  await expect.poll(taken).toEqual(expect.arrayContaining(seats));
  await page.getByRole("dialog").getByRole("button", { name: /^Pay ₹/ }).click();

  // The tickets come out here, not back in the hall, and have their codes once the payment is confirmed.
  await expect(page.getByRole("heading", { name: "You're booked" })).toBeVisible();
  for (const seat of seats) await expect(page.getByAltText(`Entry code for seat ${seat}`)).toBeAttached();
  await expect(page.getByRole("link", { name: "Google Calendar" })).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/.*dates=\d{8}T\d{6}Z/);
  await expect(page.getByRole("region", { name: "Your seats" })).toHaveCount(0);
  await page.getByRole("link", { name: "Done" }).click();

  await page.waitForURL("/tickets");
  for (const seat of seats) await expect(page.getByAltText(`Entry code for seat ${seat}`)).toBeVisible();
  const code = await page.getByAltText(`Entry code for seat ${seats[0]}`).getAttribute("src");
  expect((await page.request.get(code!)).headers()["content-type"]).toContain("image/svg");
  const file = await page.request.get((await page.getByRole("link", { name: "Apple Calendar" }).getAttribute("href"))!);
  expect(await file.text()).toContain(seats[0]);
  // Nobody else may have it.
  expect((await request.get(file.url())).status()).toBe(404);

  await page.getByRole("button", { name: /^Cancel your booking/ }).click();
  await page.getByRole("button", { name: /^Cancel and refund ₹/ }).click();
  await expect(page.getByText(/You cancelled this booking/)).toBeVisible();
  await expect.poll(async () => (await taken()).sort()).toEqual(before.sort());
});
