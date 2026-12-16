import { expect, test } from "@playwright/test";

test("local sign-in returns to the bet you were about to make", async ({ page, request }) => {
  const status = await request.get("/dev-login");
  expect(status.status()).toBe(200);

  await page.goto("/login?next=/bets/new");
  await expect(page.getByRole("link", { name: "Local dev sign-in" })).toHaveAttribute(
    "href",
    "/dev-login?next=%2Fbets%2Fnew",
  );
  await page.getByRole("link", { name: "Local dev sign-in" }).click();
  await page.getByRole("button", { name: "Ada", exact: true }).click();
  await page.waitForURL("/bets/new");
  await expect(page.getByRole("heading", { name: "Propose a bet" })).toBeVisible();
});
