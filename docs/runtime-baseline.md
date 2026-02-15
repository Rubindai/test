# Runtime Baseline

This repository is pinned to a stability-first Node LTS runtime baseline.

## Required Versions

- Node.js: `24.13.1`
- npm: `11.8.0`

## Enforcement Points

- `.nvmrc` pins Node to `24.13.1`.
- `.npmrc` enables `engine-strict=true`.
- `package.json` pins:
  - `packageManager: npm@11.8.0`
  - `engines.node: >=24.13.1 <25`
  - `engines.npm: >=11.8.0 <12`
- CI (`.github/workflows/ci.yml`) runs on Node `24.13.1`.

## Local Setup

```bash
nvm install
nvm use
npm ci
```

## Verify

```bash
node -v
npm -v
npm run check
```

Expected:

- `node -v` starts with `v24.13.1`
- `npm -v` is in the `11.8.x` line
