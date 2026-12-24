import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { delimiter } from "node:path";
import { createConsumer, removeConsumers } from "../consumerProject";
import {
  cjsSource,
  dualBuildSource,
  EXPECTED_STATE,
  esmSource,
  typedSource,
} from "../consumerSources";

setDefaultTimeout(30_000);
afterAll(removeConsumers);

/**
 * `bun run` puts a `node` that is really Bun first on PATH (the root bunfig's
 * `[run] bun = true`), so use the first `node` on PATH that isn't Bun.
 */
const findNode = (): { path: string; version: string } | undefined => {
  for (const dir of (process.env["PATH"] ?? "").split(delimiter)) {
    const path = Bun.which("node", { PATH: dir });
    if (!path) {
      continue;
    }
    const probe = Bun.spawnSync([
      path,
      "-p",
      "typeof Bun === 'undefined' && process.version",
    ]);
    const version = probe.stdout.toString().trim();
    if (probe.exitCode === 0 && version.startsWith("v")) {
      return { path, version };
    }
  }
  return undefined;
};

const node = findNode();

const runtimes = [
  { name: `Node.js ${node?.version ?? "(not found)"}`, cmd: node?.path },
  { name: "Bun", cmd: process.execPath },
];

const entrypoints = [
  { name: "ESM import (.mjs)", file: "index.mjs", source: esmSource },
  { name: "CommonJS require (.cjs)", file: "index.cjs", source: cjsSource },
  {
    name: "ESM import and CommonJS require together (.mjs)",
    file: "index.mjs",
    source: dualBuildSource,
  },
  {
    name: "TypeScript, type-stripped (.ts)",
    file: "index.ts",
    source: typedSource,
  },
] as const;

describe.concurrent.each(runtimes)("$name", ({ cmd }) => {
  test.each(entrypoints)("$name", async ({ file, source }) => {
    if (!cmd) {
      throw new Error("No Node.js on PATH, apart from Bun's `node` shim");
    }
    const consumer = await createConsumer({
      "package.json": JSON.stringify({ private: true, type: "module" }),
      [file]: source,
    });

    const result = await consumer.run([cmd, file]);

    expect(result.output).toBe(EXPECTED_STATE);
    expect(result.exitCode).toBe(0);
  });
});
