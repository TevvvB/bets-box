import { expect, test, type Browser, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import postgres from "postgres";

const databaseUrl = "postgresql://betsbox:betsbox@127.0.0.1:5432/betsbox_e2e";
const shots = "/opt/cursor/artifacts";
const question = "Sherman is cuffed within Q1 2027";

const people = {
  ada: { email: "ada@e2e.betsbox.test", name: "Ada" },
  blair: { email: "blair@e2e.betsbox.test", name: "Blair" },
  cam: { email: "cam@e2e.betsbox.test", name: "Cam" },
  dee: { email: "dee@e2e.betsbox.test", name: "Dee" },
  ellis: { email: "ellis@e2e.betsbox.test", name: "Ellis" },
  fran: { email: "fran@e2e.betsbox.test", name: "Fran" },
};

test("friends league with no season", async ({ browser }) => {
  mkdirSync(shots, { recursive: true });
  const ada = await browser.newContext({ recordVideo: { dir: "e2e/videos", size: { width: 1280, height: 800 } } });
  const adaPage = await ada.newPage();

  let invite = "";
  let betUrl = "";

  await test.step("1. Ada creates a Long-term bet with no season", async () => {
    await adaPage.goto("/dev-login");
    await adaPage.getByRole("button", { name: "Ada", exact: true }).click();
    await adaPage.waitForURL("/");
    await adaPage.getByRole("link", { name: "New bet" }).click();
    await adaPage.waitForURL("/bets/new");
    await adaPage.getByLabel("The question").fill(question);
    await adaPage.getByRole("button", { name: "Continue" }).click();
    await adaPage.getByLabel("Resolves").fill("2027-03-31T23:59");
    await adaPage.getByLabel("Season tag").selectOption("");
    await expect(adaPage.locator("span.font-semibold", { hasText: "Long-term" })).toBeVisible();
    await adaPage.screenshot({ path: `${shots}/e2e-01-long-term.png` });
    await adaPage.getByRole("button", { name: "Continue" }).click();
    await adaPage.locator("fieldset").getByRole("button", { name: "Yes" }).click();
    await adaPage.getByLabel("Opening stake").fill("100");
    await adaPage.getByRole("button", { name: "Post the bet" }).click();
    await adaPage.waitForURL(/\/bets\/[0-9a-f-]+$/);
    betUrl = new URL(adaPage.url()).pathname;
    await expect(adaPage.getByRole("heading", { level: 1, name: question })).toBeVisible();
    await expect(adaPage.getByRole("main").getByText("Long-term · open")).toBeVisible();
    await expect(adaPage.getByText("Proposed by Ada")).toBeVisible();
    await adaPage.screenshot({ path: `${shots}/e2e-02-bet-created.png` });
  });

  await test.step("2. Invite, reject a taken name, then Blair joins and sees the bet", async () => {
    await adaPage.goto("/admin");
    await adaPage.getByRole("button", { name: "Create invite link" }).click();
    invite = await adaPage.getByLabel("Invite link").inputValue();
    expect(invite).toContain("/invite/");
    await adaPage.screenshot({ path: `${shots}/e2e-03-invite.png` });

    const blair = await browser.newContext();
    const blairPage = await blair.newPage();
    await blairPage.goto(invite);
    await blairPage.getByRole("link", { name: "Join with local dev sign-in" }).click();
    await blairPage.getByLabel("Email").fill(people.blair.email);
    await blairPage.getByLabel("Name").fill("Ada");
    await blairPage.getByRole("button", { name: "Join" }).click();
    await expect(blairPage.getByText("That name is already taken. Pick another.")).toBeVisible();
    await blairPage.screenshot({ path: `${shots}/e2e-04-taken-name.png` });
    await blairPage.getByLabel("Email").fill(people.blair.email);
    await blairPage.getByLabel("Name").fill(people.blair.name);
    await blairPage.getByRole("button", { name: "Join" }).click();
    await blairPage.waitForURL("/");
    await expect(blairPage.getByText(question)).toBeVisible();
    const duringSwitch: string[] = [];
    const onRequest = (request: { url: () => string; headers: () => { [key: string]: string } }) => {
      const url = request.url();
      if (url.includes("tab=") || url.includes("_rsc") || request.headers()["rsc"]) duringSwitch.push(url);
    };
    blairPage.on("request", onRequest);
    await blairPage.getByRole("button", { name: "Hot" }).click();
    await expect(blairPage.getByRole("button", { name: "Hot" })).toHaveAttribute("aria-current", "page");
    await blairPage.waitForTimeout(300);
    blairPage.off("request", onRequest);
    expect(duringSwitch, "tab switch should not ask the server").toEqual([]);
    expect(new URL(blairPage.url()).searchParams.get("tab")).toBe("hot");
    await expect(blairPage.getByText(question)).toBeVisible();
    await blairPage.screenshot({ path: `${shots}/e2e-05-blair-sees-bet.png` });
    await blair.close();
  });

  const joined = {
    blair: await joinPerson(browser, invite, people.blair),
    cam: await joinPerson(browser, invite, people.cam),
    dee: await joinPerson(browser, invite, people.dee),
    ellis: await joinPerson(browser, invite, people.ellis),
    fran: await joinPerson(browser, invite, people.fran),
  };

  await test.step("3. Five people stake, one raise is accepted, one over-cap stake is rejected, and stakes stay anonymous", async () => {
    await adaPage.goto(betUrl);
    await adaPage.getByLabel("Invite a judge").selectOption({ label: "Fran" });
    await adaPage.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(adaPage.getByText("Judge invited.")).toBeVisible();
    await joined.fran.page.goto(betUrl);
    await joined.fran.page.getByRole("button", { name: "Accept judge seat" }).click();
    await expect(joined.fran.page.getByText("judge_accepted")).toBeVisible();
    await expect(joined.fran.page.getByRole("button", { name: "Accept judge seat" })).toHaveCount(0);

    await joined.blair.page.goto("/");
    const card = joined.blair.page.locator("article", { hasText: question });
    await card.getByRole("button", { name: "Bet" }).click();
    const sheet = joined.blair.page.getByRole("dialog", { name: "Bet" });
    await sheet.getByRole("button", { name: "Yes", exact: true }).click();
    await sheet.getByLabel("Custom amount").fill("80");
    await sheet.getByRole("button", { name: "Place stake" }).click();
    await expect(joined.blair.page.getByText("Stake posted")).toBeVisible();
    await stake(joined.cam.page, betUrl, "Yes", "40");
    await raise(joined.cam.page, "20");
    await stake(joined.dee.page, betUrl, "No", "50");

    await joined.ellis.page.goto(betUrl);
    await joined.ellis.page.locator("form").getByRole("button", { name: "No", exact: true }).click();
    await joined.ellis.page.getByRole("spinbutton", { name: "Amount" }).fill("300");
    await joined.ellis.page.getByRole("button", { name: "Take a side" }).click();
    await expect(joined.ellis.page.getByText(/cap of/)).toBeVisible();
    await joined.ellis.page.screenshot({ path: `${shots}/e2e-06-over-cap.png` });
    await joined.ellis.page.getByRole("spinbutton", { name: "Amount" }).fill("40");
    await joined.ellis.page.getByRole("button", { name: "Take a side" }).click();
    await expect(joined.ellis.page.getByText("Stake posted")).toBeVisible();

    for (const [name, person] of [
      ["Blair", joined.blair.page],
      ["Cam", joined.cam.page],
      ["Dee", joined.dee.page],
      ["Ellis", joined.ellis.page],
    ] as const) {
      await person.goto(betUrl);
      await expect(person.getByText("Pool 330 pts · 5 stakers.")).toBeVisible();
      await expect(person.getByText("Names and amounts stay hidden until it settles.")).toBeVisible();
      const body = await person.locator("main").innerText();
      for (const other of ["Blair", "Cam", "Dee", "Ellis"]) {
        if (other === name) continue;
        expect(body, `${name} should not see ${other}`).not.toContain(other);
      }
    }
    await joined.blair.page.screenshot({ path: `${shots}/e2e-07-anonymous-pool.png` });
  });

  await test.step("4. Fran rules Yes and the payouts, bankrolls, names, and alerts match", async () => {
    const db = postgres(databaseUrl, { max: 1 });
    await db`
      update public.markets
      set entry_closes_at = now() - interval '2 hours',
          resolves_at = now() - interval '1 hour'
      where question = ${question}
    `;
    await db.end();
    const stepped = await adaPage.request.get("/api/cron/step");
    expect(stepped.ok()).toBeTruthy();

    await joined.fran.page.goto(betUrl);
    await expect(joined.fran.page.getByRole("heading", { name: "Your ruling" })).toBeVisible();
    await joined.fran.page.getByLabel("Explanation").fill("The cuff is on the record.");
    await joined.fran.page.getByRole("button", { name: "yes", exact: true }).click();
    await joined.fran.page.getByRole("button", { name: "Rule" }).click();
    await expect(joined.fran.page.getByRole("heading", { name: "Ruling: yes" })).toBeVisible();
    await joined.fran.page.screenshot({ path: `${shots}/e2e-08-ruled.png` });

    await adaPage.goto(betUrl);
    await expect(adaPage.getByText("Stakes are public.")).toBeVisible();
    await expect(adaPage.getByText("Blair: payout 110")).toBeVisible();
    await expect(adaPage.getByText("Ada: payout 138")).toBeVisible();
    await expect(adaPage.getByText("Cam: payout 82")).toBeVisible();
    const payouts = await readPayouts();
    expect(payouts).toEqual([
      { name: "Ada", side: "yes", stake: 100, payout: 138 },
      { name: "Blair", side: "yes", stake: 80, payout: 110 },
      { name: "Cam", side: "yes", stake: 60, payout: 82 },
      { name: "Dee", side: "no", stake: 50, payout: 0 },
      { name: "Ellis", side: "no", stake: 40, payout: 0 },
    ]);
    const bankrolls = await readBankrolls();
    expect(bankrolls).toEqual({
      Ada: 1038,
      Blair: 1030,
      Cam: 1022,
      Dee: 950,
      Ellis: 960,
      Fran: 1000,
    });
    console.log(JSON.stringify({ payouts, bankrolls }, null, 2));
    await adaPage.screenshot({ path: `${shots}/e2e-09-payouts.png` });

    await joined.blair.page.goto("/notifications");
    await expect(joined.blair.page.getByText("settled")).toBeVisible();
    await joined.blair.page.screenshot({ path: `${shots}/e2e-10-alert.png` });
  });

  await test.step("5. Phone feed and bet page at 375px", async () => {
    await adaPage.setViewportSize({ width: 375, height: 812 });
    await adaPage.goto("/");
    await expect(adaPage.getByRole("link", { name: "New bet" })).toBeVisible();
    await adaPage.screenshot({ path: `${shots}/e2e-11-phone-feed.png` });
    await adaPage.goto(betUrl);
    await expect(adaPage.getByRole("heading", { level: 1, name: question })).toBeVisible();
    await adaPage.screenshot({ path: `${shots}/e2e-12-phone-bet.png` });
  });

  await ada.close();
  await Promise.all(Object.values(joined).map((person) => person.context.close()));
});

async function joinPerson(browser: Browser, invite: string, person: { email: string; name: string }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(invite);
  await page.getByRole("link", { name: "Join with local dev sign-in" }).click();
  await page.getByLabel("Email").fill(person.email);
  await page.getByLabel("Name").fill(person.name);
  await page.getByRole("button", { name: "Join" }).click();
  await page.waitForURL("/");
  return { context, page };
}

async function stake(page: Page, betUrl: string, side: "Yes" | "No", amount: string) {
  await page.goto(betUrl);
  await page.getByRole("button", { name: side, exact: true }).click();
  await page.getByRole("spinbutton", { name: "Amount" }).fill(amount);
  await page.getByRole("button", { name: "Take a side" }).click();
  await expect(page.getByText("Stake posted")).toBeVisible();
}

async function raise(page: Page, amount: string) {
  await page.reload();
  await page.getByRole("spinbutton", { name: "Amount" }).fill(amount);
  await page.getByRole("button", { name: "Raise stake" }).click();
  await expect(page.getByText("Stake posted")).toBeVisible();
}

async function readPayouts() {
  const db = postgres(databaseUrl, { max: 1 });
  const rows = await db<{ name: string; side: string; stake: number; payout: number }[]>`
    select u.display_name as name,
           s.side,
           sum(s.amount)::int as stake,
           coalesce(max(p.amount), 0)::int as payout
    from public.stakes s
    join public.users u on u.id = s.user_id
    join public.markets m on m.id = s.market_id
    left join (
      select user_id, market_id, sum(amount)::int as amount
      from public.ledger_entries
      where kind = 'payout'
      group by user_id, market_id
    ) p on p.market_id = s.market_id and p.user_id = s.user_id
    where m.question = ${question}
    group by u.display_name, s.side
    order by u.display_name
  `;
  await db.end();
  return rows;
}

async function readBankrolls() {
  const db = postgres(databaseUrl, { max: 1 });
  const rows = await db<{ name: string; bankroll: number }[]>`
    select u.display_name as name, b.bankroll
    from public.bankrolls b
    join public.users u on u.id = b.user_id
    order by u.display_name
  `;
  await db.end();
  return Object.fromEntries(rows.map((row) => [row.name, row.bankroll]));
}
