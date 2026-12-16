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
- Run `npm run format` and `npm run ci` before submitting.

[Architecture decisions](adr/README.md) · [MIT license](LICENSE)
