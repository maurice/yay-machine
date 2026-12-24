import { readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator } from "@playwright/test";
import { openPage } from "./helpers";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const routes = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() &&
      entry.name.endsWith(".html") &&
      entry.name !== "404.html",
  )
  .map((entry) => {
    const path = relative(dist, resolve(entry.parentPath, entry.name))
      .split(sep)
      .join("/");
    return `/${entry.name === "index.html" ? path.slice(0, -entry.name.length) : path}`;
  })
  .toSorted();

if (!routes.includes("/")) {
  throw new Error("Build the static docs site before running site:test.");
}

const captureDiagram = async (diagram: Locator, name: string) => {
  await expect(diagram).toBeVisible();
  await expect(diagram.locator("ym-state").first()).toBeVisible();
  await expect(diagram.locator("svg")).toHaveAttribute(
    "width",
    /^(?!0$)\d+(?:\.\d+)?$/,
  );
  expect(await diagram.locator("path.line").count()).toBeGreaterThan(0);
  await expect
    .poll(() =>
      diagram.locator("path.line").evaluateAll((paths) =>
        paths.every((path) => {
          const d = path.getAttribute("d");
          return !!d && !/NaN|Infinity/.test(d);
        }),
      ),
    )
    .toBe(true);
  await expect.soft(diagram.locator(".chart")).toHaveScreenshot(name);
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0.5;
    // Keep pop and wiggle animations out of the screenshots.
    // oxlint-disable-next-line typescript/unbound-method -- always invoked via `.call(this, ...)` below
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      animation.finish();
      return animation;
    };
  });
});

test("all diagrams in the built documentation", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const inventory: Record<string, number> = {};

  for (const route of routes) {
    await test.step(route, async () => {
      await openPage(page, route);
      const diagrams = page.locator("ym-chart");
      const count = await diagrams.count();
      if (count > 0) {
        inventory[route] = count;
      }
      for (let index = 0; index < count; index++) {
        const name = `${route.slice(1).replaceAll("/", "-") || "index-"}diagram-${index + 1}.png`;
        await captureDiagram(diagrams.nth(index), name);
      }
    });
  }

  expect(Object.keys(inventory).length).toBeGreaterThan(0);
  expect(`${JSON.stringify(inventory, undefined, 2)}\n`).toMatchSnapshot(
    "diagram-inventory.json",
  );
  expect(errors, "No client-side errors while rendering diagrams").toEqual([]);
});

interface ChartFixture {
  readonly states: readonly string[];
  readonly transitions: readonly (readonly [
    from: string,
    to: string,
    label: string,
  ])[];
}

const selfLoops = (...labels: string[]): ChartFixture => ({
  states: ["connected"],
  transitions: labels.map((label) => ["connected", "connected", label]),
});

const wideLabel = "UPDATE_TICKER_SUBSCRIPTIONS_AFTER_RECONNECT";

// Layouts the renderer supports that no documentation diagram exercises.
const edgeCases: Record<string, ChartFixture> = {
  // The column starts close to the state, so each loop bends in the gap
  // before entering its own row. The wide label stays inside the chart.
  "stacked-loops-widest-first": selfLoops(wideLabel, "ADD", "DEL"),
  // The column is centered on the widest label, which keeps it clear of the
  // state even though the short labels are closest to it.
  "stacked-loops-widest-last": selfLoops("ADD", "DEL", wideLabel),
};

for (const [name, fixture] of Object.entries(edgeCases)) {
  test(`edge case: ${name}`, async ({ page }) => {
    await openPage(page, "/experiments/visualizer/");
    const diagram = page.locator("ym-chart").first();
    await diagram.evaluate(async (existing, { states, transitions }) => {
      await Promise.all(
        ["ym-chart", "ym-state", "ym-transition"].map((tag) =>
          customElements.whenDefined(tag),
        ),
      );
      const chart = document.createElement("ym-chart");
      for (const name of states) {
        const state = document.createElement("ym-state");
        state.setAttribute("name", name);
        chart.append(state);
      }
      for (const [from, to, label] of transitions) {
        const transition = document.createElement("ym-transition");
        transition.setAttribute("from", from);
        transition.setAttribute("to", to);
        transition.setAttribute("label", label);
        chart.append(transition);
      }
      existing.replaceWith(chart);
    }, fixture);
    await captureDiagram(diagram, `edge-case-${name}.png`);
  });
}

test("stacked self-loops stay in bounds and clear of neighboring loop labels", async ({
  page,
}) => {
  await openPage(page, "/examples/stock-tickers/");
  const loops = page.locator('ym-transition[from="connected"][to="connected"]');
  await expect(loops).toHaveCount(3);

  const misplacedLabels = () =>
    loops.evaluateAll((labels) => {
      const chart = labels[0].closest("ym-chart")!;
      const state = chart.querySelector('ym-state[name="connected"]')!;
      const svg = chart.shadowRoot!.querySelector("svg")!;
      const transitions = Array.from(chart.querySelectorAll("ym-transition"));
      const paths = svg.querySelectorAll<SVGPathElement>("path.line");
      const left = state.getBoundingClientRect().right;
      const bounds = svg.getBoundingClientRect();
      // checkIntersection ignores strokes with pointer-events: none.
      svg.style.pointerEvents = "stroke";
      return labels
        .filter((label) => {
          const rect = label.getBoundingClientRect();
          if (rect.left < left || rect.right > bounds.right) {
            return true;
          }
          const box = svg.createSVGRect();
          box.x = rect.left - bounds.left;
          box.y = rect.top - bounds.top;
          box.width = rect.width;
          box.height = rect.height;
          const crossing = transitions.filter(
            (other, i) =>
              labels.includes(other) && svg.checkIntersection(paths[i], box),
          );
          return crossing.length !== 1 || crossing[0] !== label;
        })
        .map((label) => label.getAttribute("label"));
    });

  for (const names of [
    [wideLabel, "ADD", "DEL"],
    ["ADD", "DEL", wideLabel],
  ]) {
    await loops.evaluateAll((labels, names) => {
      labels.forEach((label, i) => label.setAttribute("label", names[i]));
    }, names);
    await expect.poll(misplacedLabels).toEqual([]);
  }

  await loops.evaluateAll((labels) => {
    for (const label of labels) {
      label.style.width = "600px";
    }
  });
  await expect.poll(misplacedLabels).toEqual([]);
});

test("stock ticker dynamically generated price diagram", async ({ page }) => {
  await openPage(page, "/examples/stock-tickers/");
  await expect(page.locator("ym-chart")).toHaveCount(1);
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.clock.runFor(100);
  await page.getByTestId("ticker-subscribe-unsubscribe").first().click();
  await page.clock.runFor(500);
  const diagrams = page.locator("ym-chart");
  await expect(diagrams).toHaveCount(2);
  await captureDiagram(
    diagrams.nth(1),
    "examples-stock-tickers-price-diagram.png",
  );
});
