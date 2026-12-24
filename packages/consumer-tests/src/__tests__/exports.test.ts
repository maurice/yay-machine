import { afterAll, expect, setDefaultTimeout, test } from "bun:test";
import { join } from "node:path";
import ts from "typescript-6";
import { createConsumer, removeConsumers } from "../consumerProject";

// TypeScript 6.0 is the newest version with the JavaScript compiler API
// (TypeScript 7's is unstable), so it lists the exports for every resolution
setDefaultTimeout(60_000);
afterAll(removeConsumers);

interface Resolution {
  readonly name: string;
  /** The importing file, whose extension makes it ESM or CommonJS */
  readonly file: string;
  /** As in tsconfig.json */
  readonly compilerOptions: Readonly<Record<string, string>>;
}

const bundler: Resolution = {
  name: "bundler",
  file: "esm.mts",
  compilerOptions: { module: "esnext", moduleResolution: "bundler" },
};

const resolutions: readonly Resolution[] = [
  ...["nodenext", "node16"].flatMap((kind) => [
    {
      name: `${kind}, ESM importer`,
      file: "esm.mts",
      compilerOptions: { module: kind, moduleResolution: kind },
    },
    {
      name: `${kind}, CommonJS importer`,
      file: "cjs.cts",
      compilerOptions: { module: kind, moduleResolution: kind },
    },
  ]),
  {
    name: "node10",
    file: "node10.ts",
    compilerOptions: {
      module: "commonjs",
      moduleResolution: "node10",
      ignoreDeprecations: "6.0",
    },
  },
];

const importer = `import * as yayMachine from "yay-machine";
export { yayMachine };
`;

const typeFormat =
  ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias;

// TypeScript has no public API for whether a symbol is read-only. A mapped
// type's modifiers aren't on its properties' declarations: they're in its
// type alias line instead
const isReadonly = (property: ts.Symbol): boolean =>
  property.declarations?.some(
    (declaration) =>
      ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Readonly,
  ) ?? false;

/**
 * A line per export and per property of an exported type, with its type, then
 * the export's declarations, which show what the types don't, such as type
 * parameter constraints and defaults
 */
const describeExport = (
  checker: ts.TypeChecker,
  exported: ts.Symbol,
): string[] => {
  const symbol =
    exported.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(exported)
      : exported;
  const print = (type: ts.Type): string =>
    // oxlint-disable-next-line typescript/no-unsafe-enum-assignment -- TypeFormatFlags are bit flags
    checker.typeToString(type, undefined, typeFormat);
  const lines: string[] = [];
  if (symbol.flags & ts.SymbolFlags.Value) {
    lines.push(`${exported.name}: ${print(checker.getTypeOfSymbol(symbol))}`);
  }
  if (symbol.flags & ts.SymbolFlags.Type) {
    const type = checker.getDeclaredTypeOfSymbol(symbol);
    lines.push(`type ${exported.name} = ${print(type)}`);
    for (const property of checker.getPropertiesOfType(type)) {
      // not property.name, which for a `unique symbol` key has a per-program id
      const key = checker.symbolToString(property);
      const prefix = isReadonly(property) ? "readonly " : "";
      const optional = property.flags & ts.SymbolFlags.Optional ? "?" : "";
      const propertyType = print(checker.getTypeOfSymbol(property));
      lines.push(`  ${prefix}${key}${optional}: ${propertyType}`);
    }
  }
  for (const declaration of symbol.declarations ?? []) {
    for (const line of declaration.getText().split("\n")) {
      lines.push(`| ${line.trim()}`);
    }
  }
  return lines;
};

interface Exports {
  readonly names: readonly string[];
  readonly lines: readonly string[];
  readonly errors: string;
}

let consumerDir: Promise<string> | undefined;

/** One consumer project, with an ESM, a CommonJS and a node10 importer */
const createImporters = (): Promise<string> =>
  (consumerDir ??= createConsumer({
    "package.json": JSON.stringify({ private: true, type: "module" }),
    "esm.mts": importer,
    "cjs.cts": importer,
    "node10.ts": importer,
  }).then((consumer) => consumer.dir));

const listExports = async ({
  file,
  compilerOptions,
}: Resolution): Promise<Exports> => {
  const dir = await createImporters();
  const path = join(dir, file);
  const { options, errors: optionErrors } = ts.convertCompilerOptionsFromJson(
    {
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      skipDefaultLibCheck: true,
      types: [],
      ...compilerOptions,
    },
    dir,
  );
  const program = ts.createProgram([path], options);
  const checker = program.getTypeChecker();
  const statement = program.getSourceFile(path)?.statements[0];
  if (!statement || !ts.isImportDeclaration(statement)) {
    throw new Error(`${file} doesn't start with an import`);
  }
  const moduleSymbol = checker.getSymbolAtLocation(statement.moduleSpecifier);
  const exports = (
    moduleSymbol ? checker.getExportsOfModule(moduleSymbol) : []
  ).toSorted((a, b) => a.name.localeCompare(b.name));
  const diagnostics = [...optionErrors, ...ts.getPreEmitDiagnostics(program)];
  const errors = ts.formatDiagnostics(diagnostics, {
    getCanonicalFileName: (fileName) => fileName,
    getCurrentDirectory: () => dir,
    getNewLine: () => "\n",
  });
  return {
    names: exports.map((exported) => exported.name),
    lines: exports.flatMap((exported) => describeExport(checker, exported)),
    errors,
  };
};

let bundlerExports: Promise<Exports> | undefined;
const listBundlerExports = (): Promise<Exports> =>
  (bundlerExports ??= listExports(bundler));

test("bundler resolves the package's types", async () => {
  const { errors, names } = await listBundlerExports();

  expect(errors).toBe("");
  expect(names).toEqual(
    expect.arrayContaining(["createMachine", "defineMachine", "YayMachine"]),
  );
});

test.each(resolutions)(
  "$name sees the same exports and types as bundler",
  async (resolution) => {
    const { errors, lines } = await listExports(resolution);

    expect(errors).toBe("");
    expect(lines).toEqual((await listBundlerExports()).lines);
  },
);
