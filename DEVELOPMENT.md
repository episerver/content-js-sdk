# Development guide

This guide are instructions for maintainers. For general installation instructions, read the [README](./README.md) file

## Pre-requirements

- [Node.js](https://nodejs.org/) — the version in [`.nvmrc`](./.nvmrc), which CI also uses. With [nvm](https://github.com/nvm-sh/nvm), run `nvm use` from the repository root.
- [pnpm](https://pnpm.io) package manager — the version in the root `packageManager` field.

## Installation

1. Clone the repository
2. Run `pnpm install` from the repository root.
3. Run `pnpm build` from the repository root to build all the packages.

### 1. Run the CLI

You can run `optimizely-cms-cli` _locally_ (i.e. run from source code) from the sample sites (for example, inside `/samples/nextjs-template`) by using the command:

```
pnpm exec optimizely-cms-cli
```

The CLI provides commands that are organised in topics. You can see them by running either of those commands:

```
pnpm exec optimizely-cms-cli
pnpm exec optimizely-cms-cli --help
```

You can also pass the `--help` flag to any command to see the flags and arguments for each of them

### 2. Run the sample site

- For `nextjs-template`, read the [README.md file in that project](./samples/nextjs-template/README.md)

## Integration Testing

This repository includes integration tests that can validate the SDK against a real Optimizely CMS instance.

### Test Coverage

- **optimizely-cms-sdk** - Content fetching using Graph API
- **optimizely-cms-cli** - Content type operations using the API

### Quick Setup

```bash
# 1. Copy environment template
cp .env.integration.template .env.integration

# 2. Add your test CMS credentials in .env.integration

# 3. (Optional) Clean up leftover test data from previous runs
cd packages/optimizely-cms-cli
pnpm test:cleanup

# 4. Run integration tests
cd packages/optimizely-cms-sdk
pnpm test:integration

cd ../optimizely-cms-cli
pnpm test:integration
```

### Details

- Tests require a dedicated test CMS instance
- GraphQL tests validate real content queries against Content Graph API
- REST API tests create and clean up test content types automatically with `TEST_` prefix
- Set `INTEGRATION_TEST_SKIP_CLEANUP=true` environment variable to debug test data
- See [INTEGRATION_TESTS.md](./INTEGRATION_TESTS.md) for comprehensive setup and troubleshooting guide

## Versioning and release workflow

This project uses [Changesets](https://github.com/changesets/changesets) for version management and releases.

### Adding a changeset

When contributing a feature or bugfix, include a changeset to document the change:

```bash
pnpm changeset
```

Follow the prompts to:

1. Select the affected package(s) (`optimizely-cms-sdk`, `optimizely-cms-cli`)
2. Choose the change type:
   - `patch` for bug fixes
   - `minor` for new features
   - `major` for breaking changes
3. Write a description (becomes the changelog entry)

Commit the generated `.changeset/*.md` file with your changes.

When the version bump PR is created, each changelog entry is automatically prefixed
with a link to its Jira ticket (via [`.issuetracker`](./.issuetracker)), read from the
branch name in the merge commit that added the changeset file.

### Release process

Releases are managed through GitHub Actions workflows. Changesets accumulate until you're ready to release.

#### Beta release (optional)

1. **Create version bump PR**
   - Go to GitHub Actions → "Create Version Bump PR"
   - Check "Pre-release mode (beta)"
   - Run workflow

2. **Review and merge**
   - Bot creates a PR that bumps versions (e.g., `2.1.0` → `2.2.0-beta.0`)
   - Review the changes and merge to `main`

3. **Publish to npm**
   - Go to GitHub Actions → "Release Packages"
   - Run workflow
   - Packages publish with `@beta` tag

4. **Test and iterate**
   - QA tests using `npm install @optimizely/cms-sdk@beta`
   - For fixes, add changesets and repeat steps 1-3 (versions bump to `beta.1`, `beta.2`, etc.)

#### Stable release

1. **Create version bump PR**
   - Go to GitHub Actions → "Create Version Bump PR"
   - Uncheck "Pre-release mode (beta)"
   - Run workflow

2. **Review and merge**
   - Bot creates a PR that bumps versions (e.g., `2.2.0-beta.1` → `2.2.0`)
   - Review and merge to `main`

3. **Publish to npm**
   - Go to GitHub Actions → "Release Packages"
   - Run workflow
   - Packages publish with `@latest` tag
   - Beta versions automatically deprecated

#### Direct stable release (skip beta)

Follow the stable release steps above. The version bump will go directly from the current version to the next stable version without a beta phase.

## CMS SaaS and PaaS

The SDK targets CMS SaaS by default, and `config({ platform: 'paas' })` switches it to CMS 13 PaaS. Everything that differs between the two goes through a platform adapter in `packages/optimizely-cms-sdk/src/graph/`:

- `platform.ts`: the `PlatformAdapter` hooks (`metadataQuery`, `readMetadata`, `contentQuery`, `normalize`) and `saasPlatform`.
- `paas.ts`: `paasPlatform`, a copy of the SaaS hooks rather than a spread of them, so SaaS changes don't reach PaaS by accident.

PaaS keeps the behaviour it has unless a change is meant for it. When adding a feature, decide which platform it is for:

- **Both platforms**: change the shared code. If PaaS queries or results change, `__test__/paasContract.test.ts` fails. Run `pnpm test -u` in the SDK package and commit the updated snapshot, so reviewers see exactly what changed for PaaS.
- **SaaS only**: wire it in through `saasPlatform`'s hooks, or behind an option only `saasPlatform` sets. Never add it unconditionally to a shared query builder (`createQuery.ts`, `util/queryUtils.ts`, `util/baseTypeUtil.ts`), because `paasPlatform` calls those too. A new builder option must also go into `createCacheKey` in `util/cache.ts`, or SaaS and PaaS share one cached query. The PaaS snapshot must not change. If PaaS can't support a content type feature (such as a new property type), make `paasPlatform` throw an `OptimizelyGraphError` naming it, rather than send a query PaaS rejects.
- **PaaS only, or a SaaS feature backported to PaaS**: change `paasPlatform` and update the snapshot.
- **A difference no hook covers**: add a hook to `PlatformAdapter`, implement it in both adapters, and call it through `context.platform`. Keep hooks few and coarse.

## Project structure

This repository is a mono-repo, meaning that multiple packages and artifacts are in the same repository.

```text
.
├── packages/
│   ├── optimizely-cms-create-app/
│   ├── optimizely-cms-cli/
│   └── optimizely-cms-sdk/
├── samples/
│   └── nextjs-template/
├── CONTRIBUTING.md
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── README.md
```

1. The directory `packages` include npm packages. These are libraries and tools that users will install from a package registry.

   - The `optimizely-cms-sdk` is the core library. Samples and the `optimizely-cms-cli` depend on this.
   - The `optimizely-cms-cli` is a CLI tool for managing the CMS.
   - The `optimizely-cms-create-app` is a project scaffolding tool for creating new applications.

2. The directory `samples` include are web applications developed to showcase the tools.
