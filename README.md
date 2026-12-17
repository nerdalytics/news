# TheNews

[Open TheNews](https://nerdalytics.github.io/news/app/) or [try the demo](https://nerdalytics.github.io/news/welcome/).

## Run locally

Use the pinned versions of [Node.js](.node-version) and [npm](package.json). Run these commands in the repository root.

```sh
npm ci --ignore-scripts
npm run dev
```

At the local address Vite prints, open `/app/` for the reader or `/welcome/` for the demo.

## Contribute

[Report a bug](https://github.com/nerdalytics/news/issues/new) or open a pull request against `main`.

- Add tests for behavior changes.
- Update interface text in [all four languages](src/i18n/).
- Pin exact dependency versions and commit [package-lock.json](package-lock.json).
- Run `npm run format` and `npm run ci` before submitting. `npm run check` requires zero Biome diagnostics, including informational findings.

[Architecture decisions](adr/README.md) · [MIT license](LICENSE)

## Test quality

`npm test` runs Vitest without coverage. `npm run ci` runs the focused mutation check before enforcing coverage across the reader, hosted feeds and build helpers.

- `npm run test:mutation` checks age filters, reading history and visit timing, gestures, browser requests, hosted feed handling, BetaList and Product Hunt. Add `-- --incremental` for repeated local runs.
- `npm run test:mutation:all` audits the reader and hosted sources on demand. To narrow the audit, append `-- --mutate src/net.ts`.
- `npm run test:review` lists uncovered mutations and tests that reached survivors without a credited kill in the latest report. Rerun mutation testing with `-- --disableBail` before judging a test. Another test may have failed first. Check whether the surviving change affects observable behavior before adding an assertion.
- `npm run test:coverage` checks lines, statements, functions and branches, including files without tests.

[test-baseline.json](test-baseline.json) sets a separate minimum for each coverage measure and the focused mutation score. A successful local `npm run ci` raises the minimums that improved. Commit the updated file with your changes. GitHub Actions rejects lower minimums and unrecorded gains. Partial runs and the wider audit leave the baseline alone.

Open `reports/mutation/mutation.html` and `coverage/index.html` locally or download the `test-reports` artifact from GitHub Actions.
