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

test("the demo placeholder lasts through hydration and artwork loading", async ({
  page,
}) => {
  const scripts = Promise.withResolvers<void>();
  const artwork = Promise.withResolvers<void>();
  await page.route("**/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.route("**/seaside.*.webp", async (route) => {
    await artwork.promise;
    await route.continue();
  });

  const loading = page.getByText("Loading, please wait...", { exact: true });
  try {
    await page.goto("/examples/tape/", { waitUntil: "commit" });
    await expect(loading).toBeVisible();
    scripts.resolve();
    await expect(page.getByTestId("tape")).toBeAttached();
    await expect(loading).toBeVisible();
    artwork.resolve();
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await expect(loading).toBeHidden();
  } finally {
    scripts.resolve();
    artwork.resolve();
  }
});

test("the tape keeps playing with the visualizer hidden and freezes on pause", async ({
  page,
}) => {
  await openPage(page, "/examples/tape/");
  const tape = page.getByTestId("tape");
  const toggle = tape.getByRole("checkbox", { name: "Show visualizer" });
  const current = tape.locator("ym-state[current]");
  const picture = tape.locator("canvas");
  await expect(toggle).toBeChecked();
  await expect(current).toHaveAttribute("name", "stopped");
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  await tape.getByRole("button", { name: "Play" }).click();
  await expect(current).toHaveAttribute("name", "playing");
  await toggle.uncheck();
  await expect(tape.locator("ym-chart")).toHaveCount(0);
  await page.clock.runFor(2_000);
  await tape.getByRole("button", { name: "Pause" }).click();
  await expect(picture).toHaveAccessibleName(/paused, 2 seconds/);
  const frame = () =>
    picture.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const frozen = await frame();
  await page.clock.runFor(1_000);
  expect(await frame()).toBe(frozen);

  await toggle.check();
  await expect(current).toHaveAttribute("name", "paused");
  await expect(current).toHaveAttribute("data", /"speed":0/);
  await expect(current).toHaveAttribute("data", /"position":2/);
  await tape.getByRole("button", { name: "Aspect ratio: 4:3" }).click();
  await expect(current).toHaveAttribute("data", /16x9/);
  expect(await frame()).not.toBe(frozen);
});

test("the tape catches up after delayed callbacks without winding past either end", async ({
  page,
}) => {
  await openPage(page, "/examples/tape/");
  const tape = page.getByTestId("tape");
  const picture = tape.locator("canvas");
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  await tape.getByRole("button", { name: "Play" }).click();
  await page.clock.fastForward(2_050);
  await expect(picture).toHaveAccessibleName(/playing, 2 seconds/);
  await page.clock.fastForward(950);
  await expect(picture).toHaveAccessibleName(/playing, 3 seconds/);

  await tape.getByRole("button", { name: "Fast forward" }).click();
  await page.clock.fastForward(60_000);
  await expect(picture).toHaveAccessibleName(/stopped, 12 seconds/);
  await tape.getByRole("button", { name: "Rewind" }).click();
  await page.clock.fastForward(60_000);
  await expect(picture).toHaveAccessibleName(/stopped, 0 seconds/);
});

test("transport buttons account for pending movement at the previous speed", async ({
  page,
}) => {
  await openPage(page, "/examples/tape/");
  const tape = page.getByTestId("tape");
  const picture = tape.locator("canvas");
  const play = tape.getByRole("button", { name: "Play" });
  const pause = tape.getByRole("button", { name: "Pause" });
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));

  // Let time pass without giving the interval a chance to run.
  const delay = (ms: number) =>
    page.evaluate((elapsed) => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + elapsed;
    }, ms);

  await play.click();
  await page.clock.runFor(3_000);
  await delay(2_000);
  await pause.click();
  await expect(picture).toHaveAccessibleName(/paused, 5 seconds/);

  await play.click();
  await delay(2_050);
  await tape.getByRole("button", { name: "Rewind" }).click();
  await expect(picture).toHaveAccessibleName(/Rewind .* 7 seconds/);
  await page.clock.runFor(50);
  await pause.click();
  await expect(picture).toHaveAccessibleName(/paused, 7 seconds/);
});

test("winding the tape changes speed and stops at both ends", async ({
  page,
}) => {
  await openPage(page, "/examples/tape/");
  const tape = page.getByTestId("tape");
  const rewind = tape.getByRole("button", { name: "Rewind" });
  const forward = tape.getByRole("button", { name: "Fast forward" });
  const current = tape.locator("ym-state[current]");
  const toggle = tape.getByRole("checkbox", { name: "Show visualizer" });
  const status = tape.getByRole("status");
  await expect(rewind).toBeDisabled();
  await page.clock.install();
  await page.clock.pauseAt(new Date());

  await toggle.uncheck();
  await forward.click();
  await forward.click();
  await page.clock.runFor(1_000);
  await expect(status).toHaveText("Fast forward at 3 times normal speed");
  await expect(tape.locator("canvas")).toHaveAccessibleName(
    /Fast forward at 3 times normal speed, 3 seconds/,
  );
  await toggle.check();
  await expect(current).toHaveAttribute("data", /"position":3/);
  for (const speed of [4, 2, -2, -3, -4, -2]) {
    await (speed > 0 ? forward : rewind).click();
    await page.clock.runFor(100);
    await expect(current).toHaveAttribute(
      "data",
      new RegExp(`"speed":${speed},`),
    );
  }
  await expect(status).toHaveText("Rewind at 2 times normal speed");
  await page.clock.runFor(2_000);
  await expect(current).toHaveAttribute("name", "stopped");
  await expect(current).toHaveAttribute("data", /"position":0/);
  await expect(rewind).toBeDisabled();

  await forward.click();
  await page.clock.runFor(6_100);
  await expect(current).toHaveAttribute("name", "stopped");
  await expect(current).toHaveAttribute("data", /"position":12/);
  await expect(forward).toBeDisabled();
  await expect(tape.getByRole("button", { name: "Play" })).toBeDisabled();
  await expect(rewind).toBeEnabled();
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

    const loading = page.getByText("Loading, please wait...", { exact: true });
    await expect(loading).toBeVisible();
    const connect = page.getByRole("button", {
      name: "Connect",
      exact: true,
      includeHidden: true,
    });
    const stock = page
      .getByTestId("stocks")
      .first()
      .getByTestId("ticker-price")
      .first();
    const subscribe = stock.locator("button");
    await expect(connect).toBeDisabled();
    await expect(subscribe).toBeDisabled();

    feedBlocked.resolve();
    await expect(loading).toBeHidden();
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
