# Development

## Bun

This project uses Bun for package management, scripts, tests, and builds.

Install [Bun](https://bun.com/docs/installation) and use the version pinned in
`package.json#packageManager`. CI reads the Bun version from the same file.
Commit `bun.lock` when changing dependencies. CI uses `bun install --frozen-lockfile`.

Node.js and npm are needed for the consumer tests (`packages/consumer-tests`),
which pack the library with npm and run it under Node, and for the
semantic-release publishing workflow. Use the Node version in `.node-version`.

## Initial setup

```sh
bun install                 # install dependencies
bun run all                 # fix, check, build, test
```

## Other scripts

```sh
bun run check               # type-check, lint, format check
bun run test                # run tests once
bun run test:watch           # run tests in watch-mode
bun run build               # bundle to dist/*.js, generate .d.ts files shared by ESM and CommonJS
```

`bun run check:types` runs Bun's built-in `bun check` in each workspace via
Turbo. It uses TypeScript 7 semantics; the `typescript` dependency is retained for
`tsc` declaration generation (`build:types`) and editor support. `bun run check`
remains the combined type, lint, and format check.

## Before committing

The pre-commit hook checks formatting on the staged snapshot, then runs type
checks, lint, the build, and tests in the working tree. The build comes first
because the consumer tests pack the built library. It doesn't auto-fix or
stage changes. Run `bun run fix` to apply fixes, review them, and stage the
changes you want to commit.

CI runs `bun run check:format` on every push and pull request. An oxfmt upgrade
can change formatting even in untouched files. After installing the updated
lockfile, run `bun run fix:format` and include any formatting changes in the
upgrade.

## Contributions

External contributions are welcome but please raise an issue or start a discussion first to ensure the idea aligns with our [philosophy](https://yay-machine.js.org/articles/why-yay-machine/#philosophy) and [goals](https://yay-machine.js.org/articles/why-yay-machine/#goals).

## Releases

To make a new release, start the manual [**release**](https://github.com/maurice/yay-machine/actions/workflows/release.yml) job in the project's Github Actions.
Tick **Dry run** to see the next version and its release notes without publishing anything.

This job uses [semantic-release](https://github.com/semantic-release/semantic-release), configured in `packages/yay-machine/.releaserc.json`, and

- works out the next semver from the commit messages since the last release
- prepends the release notes to `packages/yay-machine/CHANGELOG.md` and pushes a `chore(release)` commit with it to `main`
- tags that commit and publishes the package to the public NPM registry, with provenance
- adds a GitHub Release with the same notes, and comments on the pull requests and issues it includes

Only commits that are unscoped, or scoped `yay-machine`, count towards a release: a breaking change makes a major release, `feat` a minor one, and `fix`, `perf` or `revert` a patch.
Commits with any other scope, such as `site`, `bench` or `deps`, don't trigger a release and are left out of the notes, so scope every commit that doesn't change the published package.
The notes list `feat`, `fix`, `perf`, `revert`, `docs` and `improvement` commits, and breaking changes.
Check the notes in a dry run first. After a release, edit the GitHub Release and `CHANGELOG.md` if they need it, for example to summarise the documentation site's changes since the last release.

The job publishes to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm token is needed.
The package's trusted publisher on npmjs.com names this repository, the `release.yml` workflow and the `release` environment.
GitHub operations use the job's `GITHUB_TOKEN`, so no personal access token is needed either.

The version in `packages/yay-machine/package.json` stays `0.0.0` in git: semantic-release sets the real version only in the published package.

semantic-release and every plugin named in `.releaserc.json` are devDependencies of `packages/yay-machine`, so `bun.lock` pins them.
Keep that list complete, including the plugins semantic-release ships with: it loads plugins from the package's own `node_modules`, and Bun's isolated install doesn't hoist semantic-release's dependencies there.
The workflow runs `node_modules/.bin/semantic-release` on the Node.js version it installs (semantic-release 26 needs 26.13 or newer), not through `bun run` or npx.

Credit goes to [this article](https://dev.to/sahanonp/how-to-setup-semantic-release-with-github-actions-31f3) for the steps used to set this up.

## Documentation site (pages)

The documentation site [yay-machine.js.org/](https://yay-machine.js.org/) is deployed to GitHub pages on every push to `main`.

To build the pages site locally

```sh
bun run site:dev            # site dev server (watch mode)
bun run site:build          # static build for deployment
```

It's an [Astro Starlight](https://starlight.astro.build/) project using MDX for dynamic content.

Use VS Code Live

Using watch-mode together with the [VS Code Live Server extension](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer) is essentially all you need to get on-the-fly reloading whenever making local changes.

## Coveralls

Coverage is published to COVERALLS

- [Dashboard](https://coveralls.io/github/maurice/yay-machine)

## Renovate

This project is onboarded with Renovate for automatic dependency update PRs.

- [Dashboard](https://developer.mend.io/github/maurice/yay-machine)

## Logo

The logo is a screenshot of the [Google Fonts Nabla font](https://fonts.google.com/specimen/Nabla?preview.text=yay-machine%20&categoryFilters=Feeling:%2FExpressive%2FFuturistic).
