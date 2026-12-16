# TheNews

[Open TheNews](https://nerdalytics.github.io/news/app/) or [try it with sample articles](https://nerdalytics.github.io/news/welcome/).

## Run TheNews locally

Start Vite in the repository root with the [pinned Node.js version](.node-version) and the [npm version in `packageManager`](package.json).

```sh
npm ci --ignore-scripts
npm run dev
```

At the address Vite prints, open `/app/` for the reader or `/welcome/` for the demo.

## Contribute

[Report a bug](https://github.com/nerdalytics/news/issues/new) or open a pull request against `main`.

- Add a test for the behavior you change.
- Update all four [translations](src/i18n/) when you edit the interface text.
- Pin dependencies to exact versions and commit [package-lock.json](package-lock.json).
- Run `npm run format` and `npm run ci` before you submit.

[Architecture decisions](adr/README.md) · [MIT license](LICENSE)
