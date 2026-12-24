# Copilot Instructions for yay-machine

## Build, Test, and Lint

```sh
bun install                 # install dependencies from bun.lock
bun run all                 # fix, check, build, test (full validation)
bun run check               # type-check + lint + format check
bun run check:types         # bun check (turbo, all packages)
bun run check:lint          # oxlint (type-aware)
bun run check:format        # oxfmt
bun run fix                 # auto-fix lint + format
bun run test                # bun test (all packages)
bun run test:watch          # bun test --watch
bun run build               # turbo build (sequential, all packages)
```

### Running a single test

```sh
bun test path/to/file.test.ts                       # single file
bun test --test-name-pattern "pattern" path/to/dir  # by test name regex
```

### Site (docs)

```sh
bun run site:dev            # Astro Starlight dev server
bun run site:build          # static build
```

## Architecture

This is a **zero-dependency TypeScript state-machine library** organized as a Bun workspaces monorepo with Turbo orchestration.

### Packages

- **`packages/yay-machine`** — Core library. Exports `defineMachine`, `createMachine`, type utilities (`ExtractState`, `ExtractEvent`, `StateData`, `EventPayload`), and base interfaces (`MachineState`, `MachineEvent`). Builds to dual ESM + CJS with Bun's bundler. `tsc` emits one declaration tree, `dist/cjs/*.d.ts` (CommonJS via a nested `package.json`), for the `require` condition; the `import` condition's `dist/index.d.ts` re-exports it, so both formats share one `unique symbol` for `YayMachine.subtle.MDC` (a `Symbol.for` at runtime). Relative imports in `src` end in `.js` so the declarations resolve under Node.js module resolution; the package tsconfig uses `nodenext` to enforce this. Has no runtime dependencies.
- **`packages/example-machines`** — 18+ reference state-machine implementations (toggle, counter, login, elevator, ATM, STOMP parser, etc.). Each example lives in its own directory with a machine definition, usage file, and tests.
- **`packages/site`** — Documentation site ([yay-machine.js.org](https://yay-machine.js.org/)) built with Astro Starlight + MDX. Interactive demos use React. Deployed to GitHub Pages on push to `main`.
- **`packages/bench`** — Performance benchmarks comparing yay-machine vs xstate using Benny.
- **`packages/consumer-tests`** — Packs `yay-machine` with `npm pack` and installs the tarball into isolated temp projects to check it as a real consumer would: a `tsc` matrix (TypeScript 7, plus 6.0 and 5.9 via `typescript-6`/`typescript-5` npm aliases that Renovate keeps on their majors; ESM/CJS projects, `node16`/`nodenext`/`bundler`/`node10` resolution) that type-checks the type-level tests in `src/consumerTypeTests.ts` (also checked in the monorepo against the sources), an export comparison (`exports.test.ts`, using TypeScript 6.0's compiler API) checking that every resolution sees the same exports, types and declarations as `bundler`, Node.js and Bun runtimes (the Node.js row skips the `node` shim that `bun run` puts first on `PATH`), and Chromium (native import map, Bun and Vite bundles). Needs a real Node.js and npm, a Playwright Chromium, and a `bun run build` newer than the library's sources: it refuses to pack a missing or stale `dist`.

Within the monorepo, TypeScript resolves `yay-machine` imports to `packages/yay-machine/src` through the `@yay-machine/source` export condition (enabled via `customConditions` in the root and site tsconfigs), so type-checking and type-aware lint don't need the library to be built. Runtimes (Bun, Vite) ignore that condition and still load `dist`, so on a clean checkout run `bun run build` before tests or the site; the site's type-check also needs the Astro types that the build generates.

### Key source files (core library)

- `defineMachine.ts` — Factory function implementing the state-machine runtime (transition resolution, guards, effects, subscriptions).
- `MachineDefinitionConfig.ts` — The main configuration type that users pass to `defineMachine`. Defines states, transitions, guards, effects, and lifecycle hooks.
- `MachineInstance.ts` — The running machine interface (`state`, `start()`, `stop()`, `send()`, `subscribe()`).
- `createMachine.ts` — Convenience wrapper that calls `defineMachine(...).newInstance().start()`.

## Conventions

### TypeScript patterns

- All state and event properties are **`readonly`**. Immutability is enforced at the type level.
- States use `readonly name: string` as discriminator; events use `readonly type: string`. These follow structural typing — users define plain interfaces matching the shape rather than extending base types.
- State and event types are **discriminated unions**:
  ```typescript
  type MyState =
    | { readonly name: "idle" }
    | { readonly name: "active"; readonly count: number };
  ```
- Data transformations use spread: `{ ...state, count: state.count + 1 }`.
- Generic parameter order is always `<StateType, EventType>`.
- The project uses `erasableSyntaxOnly` in tsconfig — no enums, decorators, or constructor parameter properties.
- Type checking uses Bun's built-in `bun check` (TypeScript 7 semantics). Keep `tsc` for `.d.ts` generation; Bun's checker does not emit declarations.

### Testing

- **Test runner**: Bun test (`import { expect, test, mock } from "bun:test"`).
- **File naming**: `*.test.ts` in `__tests__/` subdirectories co-located with source.
- **Playwright**: visual tests use `*.spec.ts` (in `packages/site/visual-tests/`), which `bunfig.toml` excludes from `bun test`. Run them with `bun run site:test`.
- **Pattern**: Define machine → `newInstance()` → `start()` → `send()` events → assert `machine.state`.
- Test files allow `no-non-null-assertion`, `no-explicit-any` and `unbound-method` via oxlint overrides.

### Linting and formatting

- **Linter**: oxlint (Rust-based) with typescript, react, and unicorn plugins. Config: `.oxlintrc.json`.
- **Type-aware lint**: `.oxlintrc.json` sets `options.typeAware` (via the `oxlint-tsgolint` devDependency), so rules that need type information run in the normal lint pass. `typescript/no-deprecated` flags any use of a `@deprecated` symbol, so use the replacement named in the diagnostic (e.g. `WarningCircleIcon` instead of the deprecated `WarningCircle`). `no-unsafe-type-assertion` and `no-unnecessary-type-parameters` are off because the library deliberately uses casts and generic internals, and `restrict-template-expressions` allows `never` for exhaustive `default` branches.
- Suppress a justified finding with `// oxlint-disable-next-line <rule> -- <reason>`. Avoid this in example machines, which are embedded verbatim in the docs via `?raw` imports; prefer a small code change (e.g. `void` on a deliberately unawaited promise).
- **Formatter**: oxfmt (Rust-based). 80 char print width, import sorting enabled (no newlines between groups). Config: `.oxfmtrc.json`.
- `no-param-reassign` is enforced. Unused vars prefixed with `_` are allowed.

### Site styling (StyleX)

- Custom React components in `packages/site` are styled with StyleX (`stylex.create` + `stylex.props`), co-located in the component file. Don't add per-component `.css` files. `src/styles/custom.css` is only for global Starlight overrides; Lit `ym-*` elements and Astro components keep their own `css` templates and scoped `<style>` blocks.
- `packages/site/stylex.integration.mjs` wires StyleX into Astro and fails `site:build` if StyleX's CSS doesn't reach every page. It relies on a `@stylexjs/unplugin` internal (`__stylexCollectCss`), so check it first when upgrading `@stylexjs/*` (dependabot groups them).
- Use `notContent(...)` instead of `stylex.props(...)` on elements inside docs prose, to keep Starlight's `not-content` class.
- StyleX rejects some shorthands (`border`, `background`, `animation`): use longhands. Style values are validated by `@stylexjs/eslint-plugin` (`stylex/valid-styles`), which oxlint runs as a JS plugin; TypeScript doesn't check them.
- Starlight colour tokens are in `src/styles/starlight.stylex.ts`. `defineConsts`, `defineVars` and `defineMarker` must be exported from a `*.stylex.ts` file.
- Class names are generated, so Playwright tests select by `data-testid`, never by class.

### Commits

- **Conventional commits** enforced by commitlint + husky. Format: `type(scope): subject`.
- **Scopes decide what's released:** only unscoped (or `yay-machine`-scoped) commits trigger a release or appear in its notes. Give every commit that doesn't change the published package a scope, e.g. `fix(site):`, `feat(bench):`, `test(consumer-tests):`.
- Releases are automated via semantic-release triggered manually from GitHub Actions (`release.yml`, with a dry-run option). The config is `packages/yay-machine/.releaserc.json`; it publishes with npm trusted publishing (OIDC, no token) and commits `packages/yay-machine/CHANGELOG.md` (generated, so oxfmt ignores it) to `main`. The library's `package.json` version stays `0.0.0` in git. semantic-release and every plugin in `.releaserc.json` are devDependencies of `packages/yay-machine` (Bun's isolated install doesn't hoist the plugins semantic-release depends on, so they must be listed too), and the workflow runs `node_modules/.bin/semantic-release` on Node.js 26.

### Code organization

- One concept per file. Each example machine directory has `index.ts` re-exporting its public API.
- `scripts/sync-docs.ts` syncs API documentation and bundlephobia data to the site package.
