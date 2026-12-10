# Agent instructions

A pnpm monorepo for the Optimizely CMS JavaScript SDK. The published packages live in
`packages/`, and example apps in `samples/`.

## Style

- Code: follow [CODE_STYLE.md](./CODE_STYLE.md). Read it before writing or changing
  TypeScript.
- Documentation: follow [docs/STYLE.md](./docs/STYLE.md).

## Checks

Run these before you finish a change. CI runs them too, and also builds `samples/`.

- `pnpm lint`: ESLint, enforcing most of CODE_STYLE.md. Lint problems are errors.
- `pnpm format:check`: Prettier.
- `pnpm test`: each package's vitest suite, most with `--typecheck`.
- `pnpm build`: TypeScript builds of every package.

A pre-commit hook runs `eslint --fix` and Prettier on staged files.

## Changesets

A change to a published package needs a changeset in `.changeset/`.
