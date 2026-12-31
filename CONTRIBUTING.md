# Contributing

## Set up

You need Node 22 or newer. `.nvmrc` names the version the checks use.

```console
npm install
npm run dev
npm run check
```

`npm run check` runs what GitHub runs: formatting, types, lint, unit tests with coverage, the build and the browser tests. The browser tests use the Chrome on your computer.

## Where things go

- **The rules for patients live in `service/rules/`**, one file for each. If a rule changes, change it there and in the [technical specification](docs/technical-specification.md).
- **`service/` never imports from `src/`**, uses only what Node and browsers share (except `service/node.ts`), and never calls out. `test/boundaries.test.ts` checks all three.
- **What happens to an order lives in `src/desk.ts`**, with nothing from React in it.
- The patients and orders in `src/data` are written by `node scripts/make-data.mjs`. Change the script, not the files. After a change in the rules or the data, `node scripts/count.mjs` writes the numbers on the first page again.
- **`src/system` is a copy.** It comes from [Healthcare AI Components](https://github.com/j2project/healthcare-ai-components). Change the part there, release it, and copy it here with that repo’s `scripts/sync-system.mjs`. The same goes for the files listed in `src/system/SYSTEM.json`.
- `index.html` and the files in `public` are made by a script in the same repo.
- [Design decisions](docs/design-decisions.md) says why things are the way they are. Read it before you change how something behaves.

## Pull requests

- One purpose for each. Formatting never travels with a change in behavior.
- A fault that is fixed has a test that fails without the fix.
- An exception to a lint rule names one rule, sits on one line and says why.
- Use made-up people and records only.
