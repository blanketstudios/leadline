# Contributing to Leadline

Thanks for your interest. Leadline is a browser-based viewer for EEG and sleep recordings in EDF, EDF+ and BDF. See [README.md](README.md) for what it does and how to use it.

## What you need

Node.js 22.12 or a later 22 release, 24, or 26 and newer.

## Build

```sh
npm ci
npm run build
```

`npm ci` installs the dependencies (about 3 seconds on Linux, 7 seconds on Windows). `npm run build` type-checks the code and builds the static site into `dist/` (about 4 seconds on Linux, 6 seconds on Windows). For local development with hot reload, run `npm run dev` instead.

## Test

```sh
npm test
```

This runs the unit tests with vitest (243 tests). Some tests need downloaded reference data; without it, run `LEADLINE_ALLOW_MISSING_DATA=1 npm test` to run only the tests that need no downloaded files. On a clean GitHub Linux runner the suite takes about 4 seconds; on Windows about 5 seconds.

The browser tests (`node tests/browser/run-harness.mjs` and `node tests/browser/app-e2e.mjs`) need Google Chrome installed and are not part of `npm test`.

## Picking an issue

Look for the [good first issue](https://github.com/draarivpatel-ui/leadline/labels/good%20first%20issue) or [help wanted](https://github.com/draarivpatel-ui/leadline/labels/help%20wanted) label. Ask in the issue that you take it, and it is then kept for you.

## Changes and tests

Every change needs a test that fails without it. Add the test in the same pull request as the change. Run the whole suite before opening a pull request.

## AI help

AI tools are fine when said openly in the pull request.

## License

By contributing you agree that your contribution is licensed under the MIT License in [LICENSE](LICENSE).
