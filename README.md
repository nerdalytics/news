# TheNews

[Open TheNews](https://nerdalytics.github.io/news/) or [try the demo](https://nerdalytics.github.io/news/welcome/).

## Run locally

Use the Node.js version in [.node-version](.node-version) and the npm version
in [package.json](package.json). From the repository root, run

```sh
npm ci --ignore-scripts
npm run dev
```

Open `/app/` or `/welcome/` at the local address Vite prints.

## Contribute

[Report an issue](https://github.com/nerdalytics/news/issues) or open a pull request against `main`.

- Include a test for the behavior you change.
- Update all four [translations](src/i18n/) when you change interface text.
- Pin dependencies to exact versions and commit the lockfile.
- Run `npm run format` and `npm run ci` before submitting.

[Architecture decisions](adr/README.md) · [MIT license](LICENSE)
