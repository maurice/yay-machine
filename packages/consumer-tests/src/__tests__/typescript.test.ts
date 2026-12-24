import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createConsumer, removeConsumers } from "../consumerProject";
import {
  typedCjsHelperSource,
  typedDualTypesSource,
  typedSource,
} from "../consumerSources";

// Concurrent JS-based tsc runs (5.9 and 6.0) take up to ~40s each on CI
setDefaultTimeout(120_000);
afterAll(removeConsumers);

const typeTestsSource = readFileSync(
  join(import.meta.dir, "../consumerTypeTests.ts"),
  "utf8",
);

const tscBin = (packageName: string): string => {
  const packageJsonPath = Bun.resolveSync(
    `${packageName}/package.json`,
    import.meta.dir,
  );
  const { bin } = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
    bin: { tsc: string };
  };
  return join(dirname(packageJsonPath), bin.tsc);
};

interface Compiler {
  readonly name: string;
  readonly bin: string;
  /** Runs the `legacyOnly` cases */
  readonly legacy: boolean;
  /** Needed by the `legacyOnly` cases, whose options this version deprecated */
  readonly ignoreDeprecations?: string;
}

const compilers: readonly Compiler[] = [
  { name: "TypeScript 7", bin: tscBin("typescript"), legacy: false },
  {
    name: "TypeScript 6.0",
    bin: tscBin("typescript-6"),
    legacy: true,
    ignoreDeprecations: "6.0",
  },
  { name: "TypeScript 5.9", bin: tscBin("typescript-5"), legacy: true },
];

interface ResolutionCase {
  readonly packageType: "module" | "commonjs";
  readonly module: string;
  readonly moduleResolution: string;
  /** Deprecated in TypeScript 6 and removed in 7 */
  readonly legacyOnly?: boolean;
}

// node16 and node18 can't require() ESM, so their CommonJS cases check that
// the require condition gets CommonJS-format types
const nodeModules = [
  { module: "node16", moduleResolution: "node16" },
  { module: "node18", moduleResolution: "nodenext" },
  { module: "node20", moduleResolution: "nodenext" },
  { module: "nodenext", moduleResolution: "nodenext" },
];

const cases: readonly ResolutionCase[] = [
  ...(["module", "commonjs"] as const).flatMap((packageType) =>
    nodeModules.map((options) => ({ packageType, ...options })),
  ),
  { packageType: "module", module: "esnext", moduleResolution: "bundler" },
  { packageType: "module", module: "preserve", moduleResolution: "bundler" },
  {
    packageType: "commonjs",
    module: "commonjs",
    moduleResolution: "node10",
    legacyOnly: true,
  },
];

const tsconfig = (
  compilerOptions: Readonly<Record<string, string>>,
  files: readonly string[],
): string =>
  JSON.stringify({
    compilerOptions: {
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      types: [],
      ...compilerOptions,
    },
    files,
  });

describe.concurrent.each(compilers)("$name", (compiler) => {
  const { bin, legacy, ignoreDeprecations } = compiler;
  for (const testCase of cases.filter((c) => legacy || !c.legacyOnly)) {
    const { packageType, module, moduleResolution, legacyOnly } = testCase;
    const name = `"type": "${packageType}", module: ${module}, moduleResolution: ${moduleResolution}`;

    test(name, async () => {
      const consumer = await createConsumer({
        "package.json": JSON.stringify({ private: true, type: packageType }),
        "tsconfig.json": tsconfig(
          {
            module,
            moduleResolution,
            ...(legacyOnly && ignoreDeprecations ? { ignoreDeprecations } : {}),
          },
          ["index.ts", "typeTests.ts"],
        ),
        "index.ts": typedSource,
        "typeTests.ts": typeTestsSource,
      });

      const result = await consumer.run([bin, "-p", "tsconfig.json"]);

      expect(result.output).toBe("");
      expect(result.exitCode).toBe(0);
    });
  }

  // The import and require conditions have separate declaration files, which
  // must still agree on the `unique symbol` type of the MDC key
  test("ESM module passes a machine to a CommonJS module", async () => {
    const consumer = await createConsumer({
      "package.json": JSON.stringify({ private: true, type: "module" }),
      "tsconfig.json": tsconfig(
        { module: "nodenext", moduleResolution: "nodenext" },
        ["index.ts"],
      ),
      "index.ts": typedDualTypesSource,
      "helper.cts": typedCjsHelperSource,
    });

    const result = await consumer.run([bin, "-p", "tsconfig.json"]);

    expect(result.output).toBe("");
    expect(result.exitCode).toBe(0);
  });
});
