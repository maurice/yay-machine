## [1.6.0](https://github.com/maurice/yay-machine/compare/v1.5.0...v1.6.0) (2026-12-24)

This release fixes yay-machine's TypeScript types for projects that use Node.js module resolution or CommonJS ([#641](https://github.com/maurice/yay-machine/issues/641)). The API hasn't changed, so you can upgrade from 1.5.0 without changing your code.

### yay-machine

#### Bug fixes

* **Types with Node.js module resolution:** relative imports in the published `.d.ts` files now end in `.js`. Before, TypeScript couldn't follow them with `"module"` set to `node16`, `node18`, `node20` or `nodenext`, so imports such as `defineMachine` failed with TS2305 ("has no exported member").
* **Types for CommonJS:** `require("yay-machine")` now gets CommonJS-format declarations, which fixes TS1479 in CommonJS files with `"module": "node16"` or `"node18"`.
* **Same `YayMachine.subtle.MDC` in both builds:** the ESM and CommonJS builds now share one key (`Symbol.for("yay-machine.MDC")`), so it works when a project loads both.

#### Packaging

* Test files are no longer published, so the package is about a third smaller (36 files instead of 58, and 100 kB instead of 146 kB unpacked).
* The package is now published from GitHub Actions through npm trusted publishing, with a provenance attestation.
* A new consumer test suite installs the packed package and checks it with TypeScript 5.9, 6 and 7. It covers ESM and CommonJS projects with `node10`, `node16`, `nodenext` and `bundler` resolution, and runs the package in Node.js, Bun and Chromium.

### Also since 1.5.0: documentation site

These went live on [yay-machine.js.org](https://yay-machine.js.org/) when they were merged; they aren't part of the package.

* A new [Benchmarks](https://yay-machine.js.org/articles/benchmarks/) page compares yay-machine with XState on realistic workloads as well as feature micro-benchmarks.
* You can now connect and disconnect the [stock ticker](https://yay-machine.js.org/examples/stock-tickers/) example.
* State diagrams draw conditional transitions that share a target only once, and no longer show an empty data section for states without data.
* The bundle-size comparison is updated for XState 5.33.4 and yay-machine 1.5.0.
