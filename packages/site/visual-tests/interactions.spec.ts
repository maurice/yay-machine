import { expect, test } from "@playwright/test";
import { openPage } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let seed = 12345;
    Math.random = () => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 2 ** 32;
    };
  });
});

test("stock ticker paths stay centered as the connected state expands", async ({
  page,
}) => {
  await openPage(page, "/examples/stock-tickers/");
  const diagram = page.locator("ym-chart");
  await expect(diagram.locator("svg")).toBeVisible();

  const centeredLabels = () =>
    diagram.evaluate((chart) => {
      const svg = chart.shadowRoot!.querySelector("svg")!;
      const bounds = svg.getBoundingClientRect();
      const paths = svg.querySelectorAll<SVGPathElement>("path.line");
      return Array.from(chart.querySelectorAll("ym-transition"))
        .filter((label, index) => {
          const rect = label.getBoundingClientRect();
          return paths[index].isPointInStroke({
            x: rect.x + rect.width / 2 - bounds.x,
            y: rect.y + rect.height / 2 - bounds.y,
          });
        })
        .map((label) => label.label);
    });
  const events = expect.arrayContaining([
    "CONNECT",
    "ADD_TICKER",
    "REMOVE_TICKER",
    "RECEIVED_DATA",
  ]);
  await expect.poll(centeredLabels).toEqual(events);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(
    diagram.locator('ym-state[name="connected"][current]'),
  ).toBeVisible();
  await expect.poll(centeredLabels).toEqual(events);
});

test("stock subscriptions wait for the simulated price feed to load", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const feedBlocked = Promise.withResolvers<void>();
  let feedRequested = false;
  await page.route(/\/_astro\/priceSocket\.[^/]+\.js$/, async (route) => {
    feedRequested = true;
    await feedBlocked.promise;
    await route.continue();
  });

  try {
    await openPage(page, "/examples/stock-tickers/");
    await expect.poll(() => feedRequested).toBe(true);
    await page.clock.install();
    await page.clock.pauseAt(new Date());

    const connect = page.getByRole("button", { name: "Connect", exact: true });
    const stock = page
      .getByTestId("stocks")
      .first()
      .getByTestId("ticker-price")
      .first();
    const subscribe = stock.locator("button");
    await expect(connect).toBeDisabled();
    await expect(subscribe).toBeDisabled();

    feedBlocked.resolve();
    await connect.click();
    await page.clock.runFor(100);
    await expect(subscribe).toBeEnabled();
    await subscribe.click();
    await page.clock.runFor(2_500);
    await expect(stock.getByTestId("ticker-value")).not.toHaveText("");
    expect(errors).toEqual([]);
  } finally {
    feedBlocked.resolve();
  }
});

test("stock feed loading failures are shown to the user", async ({ page }) => {
  await page.route(/\/_astro\/priceSocket\.[^/]+\.js$/, (route) =>
    route.abort("failed"),
  );
  await openPage(page, "/examples/stock-tickers/");

  await expect(page.getByRole("alert")).toContainText(
    "Unable to load the simulated price feed",
  );
  await expect(
    page.getByRole("button", { name: "Connect", exact: true }),
  ).toBeDisabled();
});

test("stock subscriptions share prices and clean up independently", async ({
  page,
}) => {
  const errors: string[] = [];
  const networkSockets: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (socket) => networkSockets.push(socket.url()));
  await openPage(page, "/examples/stock-tickers/");
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  const connect = page.getByRole("button", { name: "Connect", exact: true });
  const disconnect = page.getByRole("button", {
    name: "Disconnect",
    exact: true,
  });
  const stocks = page.getByTestId("stocks");
  const first = stocks.nth(0).getByTestId("ticker-price").first();
  const second = stocks.nth(1).getByTestId("ticker-price").first();

  await connect.click();
  await page.clock.runFor(100);
  await expect(first.locator("button")).toBeEnabled();
  await first.locator("button").click();
  await second.locator("button").click();
  await expect(disconnect).toBeEnabled();
  await page.clock.runFor(2_000);
  await expect(first.getByTestId("ticker-value")).not.toHaveText("");
  const firstPrice = await first.getByTestId("ticker-value").innerText();
  await expect(second.getByTestId("ticker-value")).toHaveText(firstPrice);

  await first.locator("button").click();
  await expect(first.getByTestId("ticker-value")).toHaveText("");
  await expect(second.getByTestId("ticker-value")).toHaveText(firstPrice);
  await page.clock.runFor(8_000);
  await expect(second.getByTestId("ticker-value")).not.toHaveText(firstPrice);

  await second.locator("button").click();
  await expect(second.getByTestId("ticker-value")).toHaveText("");

  // disconnecting ends every subscription
  await first.locator("button").click();
  await page.clock.runFor(2_500);
  await expect(first.getByTestId("ticker-value")).not.toHaveText("");
  await disconnect.click();
  await expect(connect).toBeEnabled();
  await expect(disconnect).toBeDisabled();
  await expect(first.locator("button")).toBeDisabled();
  await expect(first.getByTestId("ticker-value")).toHaveText("");

  await connect.click();
  await page.clock.runFor(100);
  await expect(first.locator("button")).toBeEnabled();
  await first.locator("button").click();
  await page.clock.runFor(2_500);
  await expect(first.getByTestId("ticker-value")).not.toHaveText("");
  expect(errors).toEqual([]);
  expect(networkSockets).toEqual([]);
});

test("a stock connection can be cancelled before its socket opens", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openPage(page, "/examples/stock-tickers/");
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  const connect = page.getByRole("button", { name: "Connect", exact: true });
  const disconnect = page.getByRole("button", {
    name: "Disconnect",
    exact: true,
  });
  const stock = page
    .getByTestId("stocks")
    .first()
    .getByTestId("ticker-price")
    .first();
  await connect.click();
  await expect(disconnect).toBeEnabled();
  await expect(stock.locator("button")).toBeDisabled();
  await disconnect.click();
  await expect(connect).toBeEnabled();
  await connect.click();
  await page.clock.runFor(100);
  await expect(stock.locator("button")).toBeEnabled();
  await stock.locator("button").click();
  await page.clock.runFor(2_500);

  await expect(stock.getByTestId("ticker-value")).not.toHaveText("");
  expect(errors).toEqual([]);
});

test("fullscreen preserves the stock connection and exits using Escape or the toggle", async ({
  page,
}) => {
  await openPage(page, "/examples/stock-tickers/");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const subscribe = page.getByTestId("ticker-subscribe-unsubscribe").first();
  await expect(subscribe).toBeEnabled();
  const toggle = page.getByTestId("full-screen-toggle").first();
  await toggle.scrollIntoViewIfNeeded();
  const scrollTop = await page.evaluate(
    () => document.documentElement.scrollTop,
  );

  await toggle.click();
  await expect(page.locator("body")).toHaveClass(/full-screen/);
  await expect(subscribe).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toHaveClass(/full-screen/);
  await expect(subscribe).toBeEnabled();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollTop))
    .toBe(scrollTop);

  await toggle.click();
  await expect(page.locator("body")).toHaveClass(/full-screen/);
  await page.getByTestId("full-screen-toggle").click();
  await expect(page.locator("body")).not.toHaveClass(/full-screen/);
  await expect(subscribe).toBeEnabled();
});

test("the wallet restores an invalid card after it is ejected", async ({
  page,
}) => {
  await openPage(page, "/quick-start/");
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  const wallet = page.getByTestId("wallet");
  const card = wallet.getByTestId("bank-card").filter({ hasText: "1*?" });
  const inertCards = wallet.locator('[data-testid="bank-card"][data-inert]');
  const cardInReader = page.getByTestId("card-reader").getByTestId("bank-card");
  await card.click();
  await expect(card).toHaveCSS("visibility", "hidden");
  await expect(inertCards).toHaveCount(3);
  await expect(cardInReader).toHaveText("1*?");

  await page.clock.runFor(6_000);
  await expect(card).toHaveCSS("visibility", "visible");
  await expect(inertCards).toHaveCount(0);
  await expect(cardInReader).toHaveCount(0);
});
