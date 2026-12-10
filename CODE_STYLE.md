# Code style guide

This guide is for anyone writing TypeScript in this repository, people and AI agents
alike. It covers the decisions a formatter cannot make. For writing documentation, see
[docs/STYLE.md](./docs/STYLE.md).

The rules are partially based on  [Google TypeScript style guide](https://ts.dev/style/) and add the
team's own decisions for this codebase.

## Contents

- [How to read this guide](#how-to-read-this-guide)
- [1. Formatting](#1-formatting)
  - [1.1 Prettier](#11-prettier)
  - [1.2 Encoding](#12-encoding)
- [2. Naming](#2-naming)
  - [2.1 Cases](#21-cases)
  - [2.2 Descriptive names](#22-descriptive-names)
  - [2.3 Acronyms](#23-acronyms)
  - [2.4 No type information in names](#24-no-type-information-in-names)
  - [2.5 Boolean names](#25-boolean-names)
  - [2.6 Type parameters](#26-type-parameters)
  - [2.7 Private and internal names](#27-private-and-internal-names)
  - [2.8 File names](#28-file-names)
- [3. Modules, imports and exports](#3-modules-imports-and-exports)
  - [3.1 Named exports](#31-named-exports)
  - [3.2 Import by package name](#32-import-by-package-name)
  - [3.3 Relative import paths](#33-relative-import-paths)
  - [3.4 Node built-ins](#34-node-built-ins)
  - [3.5 Type-only imports](#35-type-only-imports)
  - [3.6 Few exports per module](#36-few-exports-per-module)
  - [3.7 Generic helpers](#37-generic-helpers)
  - [3.8 Where types live](#38-where-types-live)
  - [3.9 Banned module syntax](#39-banned-module-syntax)
  - [3.10 Large files](#310-large-files)
  - [3.11 Section separators](#311-section-separators)
- [4. Functions](#4-functions)
  - [4.1 Function form](#41-function-form)
  - [4.2 Expression bodies](#42-expression-bodies)
  - [4.3 One job per function](#43-one-job-per-function)
  - [4.4 Pure functions](#44-pure-functions)
  - [4.5 Parameters are not mutated](#45-parameters-are-not-mutated)
  - [4.6 Options objects](#46-options-objects)
  - [4.7 Variable order](#47-variable-order)
  - [4.8 Early returns](#48-early-returns)
- [5. Types](#5-types)
  - [5.1 Type aliases](#51-type-aliases)
  - [5.2 Discriminated unions](#52-discriminated-unions)
  - [5.3 No new any](#53-no-new-any)
  - [5.4 Assertions](#54-assertions)
  - [5.5 Suppressing type errors](#55-suppressing-type-errors)
  - [5.6 Return types](#56-return-types)
  - [5.7 Unions instead of enums](#57-unions-instead-of-enums)
  - [5.8 Optional values](#58-optional-values)
  - [5.9 Readonly data](#59-readonly-data)
  - [5.10 Array types](#510-array-types)
  - [5.11 Simple types](#511-simple-types)
  - [5.12 Return-only generics](#512-return-only-generics)
- [6. Language features](#6-language-features)
  - [6.1 const and let](#61-const-and-let)
  - [6.2 Array methods](#62-array-methods)
  - [6.3 Iterating objects](#63-iterating-objects)
  - [6.4 Braces](#64-braces)
  - [6.5 Ternaries](#65-ternaries)
  - [6.6 Defaults](#66-defaults)
  - [6.7 Async code](#67-async-code)
  - [6.8 Throwing errors](#68-throwing-errors)
  - [6.9 Catching errors](#69-catching-errors)
  - [6.10 Equality](#610-equality)
  - [6.11 Switch statements](#611-switch-statements)
  - [6.12 Classes](#612-classes)
  - [6.13 Spread](#613-spread)
  - [6.14 Type conversion](#614-type-conversion)
  - [6.15 Magic values](#615-magic-values)
  - [6.16 Console output](#616-console-output)
  - [6.17 Leftover debugging](#617-leftover-debugging)
- [7. Comments](#7-comments)
  - [7.1 JSDoc](#71-jsdoc)
  - [7.2 Explanations go inline](#72-explanations-go-inline)
  - [7.3 What a comment is for](#73-what-a-comment-is-for)
  - [7.4 Param and return tags](#74-param-and-return-tags)
  - [7.5 TODOs](#75-todos)
- [8. Tests](#8-tests)
  - [8.1 Test location](#81-test-location)
  - [8.2 Test file names](#82-test-file-names)
  - [8.3 No network or processes](#83-no-network-or-processes)
  - [8.4 Test names](#84-test-names)
  - [8.5 PaaS snapshot](#85-paas-snapshot)
- [9. Package-specific rules](#9-package-specific-rules)
  - [9.1 CLI output](#91-cli-output)
  - [9.2 SaaS and PaaS](#92-saas-and-paas)
  - [9.3 React components](#93-react-components)
- [10. Changing this guide](#10-changing-this-guide)

## How to read this guide

- **Must** is a rule. Break it only with a comment explaining why.
- **Should** is the default. Deviate when there is a clear reason.
- **May** is a matter of taste.
- When the guide says nothing, match the surrounding file, then the other files in its
  folder.
- Existing code that breaks a rule is not a reason to repeat it. Fix it when you touch that
  code for another reason, not in unrelated PRs.

Every rule is a numbered heading (§3.2), so reviews and config comments can link to it.

## 1. Formatting

### §1.1 Prettier

Formatting **must** be left to [Prettier](./.prettierrc) and
[EditorConfig](./.editorconfig). Do not adjust formatting by hand or argue about it in
review. The main settings are 2-space indentation, single quotes, semicolons, trailing
commas, a 90-character line width, and arrow parameters without parentheses when there is
only one (`it => it.id`).

A pre-commit hook runs `eslint --fix` and Prettier on the staged files, and blocks the commit
if a lint error is left that it can't fix. `pnpm install` installs it. Run `pnpm lint` and `pnpm format:check` to check the whole codebase, as CI does.

### §1.2 Encoding

Files **must** be UTF-8 with LF line endings.

## 2. Naming

### §2.1 Cases

| Case             | For                                                                       |
| ---------------- | ------------------------------------------------------------------------- |
| `UpperCamelCase` | Classes, types, interfaces, type parameters, React components             |
| `lowerCamelCase` | Variables, parameters, functions, methods, properties                     |
| `CONSTANT_CASE`  | Module-level constants that never change (`DEFAULT_TIMEOUT`, `MAX_DEPTH`) |

A value that is mutated or created per call is not a constant, even if it is declared with
`const`.

```ts
const DEFAULT_TIMEOUT = 10_000; // never changes: CONSTANT_CASE
const contentTypes = new Map<string, ContentType>(); // mutated: lowerCamelCase

export function createClient(options: ClientOptions) {
  const baseUrl = options.url ?? DEFAULT_URL; // created per call: lowerCamelCase
}
```

### §2.2 Descriptive names

Names **should** be descriptive, not abbreviated: `contentType`, not `ct`. Short names are
fine in scopes of a few lines. The accepted short names are:

- `acc` for a `reduce` accumulator
- `it` (iterator) for the callback parameter in `map`/`filter`/`find`
- `prop` for a property parameter
- `ctx` for a context
- `src` and `dest` for a source and destination

```ts
// Avoid
const r = items.filter(x => x.t === 'page').map(x => x.k);

// Prefer
const pageKeys = items.filter(it => it.type === 'page').map(it => it.key);
```

### §2.3 Acronyms

Abbreviations and acronyms count as one word.

```ts
// Avoid
function getCMSURL() {}
const graphQLID = '...';

// Prefer
function getCmsUrl() {}
const graphQlId = '...';
```

### §2.4 No type information in names

Types do not get an `I` prefix, and are named after the concept, not their kind.

```ts
// Avoid
type IClientOptions = { url: string };
type PlatformType = 'saas' | 'paas';
const contentArray = await getItems();

// Prefer
type ClientOptions = { url: string };
type Platform = 'saas' | 'paas';
const items = await getItems();
```

### §2.5 Boolean names

Booleans and functions that return them **should** start with `is`, `has`, `can` or
`should`.

```ts
// Avoid
const preview = searchParams.has('preview_token');
function composition(content: Content): boolean {}

// Prefer
const isPreview = searchParams.has('preview_token');
function hasComposition(content: Content): boolean {}
```

### §2.6 Type parameters

A single type parameter is `T`. With several, give each a descriptive name with a `T`
prefix.

```ts
// Avoid
function mapValues<T1, T2>(record: Record<string, T1>, fn: (value: T1) => T2) {}

// Prefer
function toArray<T>(item: T | T[]): T[] {}
function mapValues<TValue, TResult>(
  record: Record<string, TValue>,
  fn: (value: TValue) => TResult,
) {}
```

### §2.7 Private and internal names

Do not prefix or suffix names with `_` to mark them private. Use `private` or simply don't
export the name. A double underscore (`__context`, `__composition`) marks an SDK-internal
field on content objects. Never export types for those fields from a package entry point.

A bare `_` is the only accepted name for a parameter or destructured value that is not used.

```ts
// Avoid
items.map((_item, index) => index);
const { extends: _extends, ...rest } = contentType;

// Prefer
items.map((_, index) => index);
const { extends: _, ...rest } = contentType;
```

### §2.8 File names

- `camelCase.ts` by default (`createQuery.ts`, `queryUtils.ts`)
- `PascalCase.tsx` for files whose main export is a React component (`FormWrapper.tsx`)
- `kebab-case.ts` only where the file name becomes a public name, such as oclif commands
  (`commands/danger/delete-all-content-types.ts` becomes `danger delete-all-content-types`)
- `index.ts` only for a folder's public entry point

## 3. Modules, imports and exports

### §3.1 Named exports

Use named exports. Default exports are allowed only where a framework requires them (oclif
commands and hooks, Next.js and Astro pages, templates). A named export has a single name
everywhere, which keeps search and rename reliable.

```ts
// Avoid
export default function createClient() {}

// Prefer
export function createClient() {}
```

### §3.2 Import by package name

Import by package name (`@optimizely/cms-sdk`, `@optimizely/cms-sdk/react/server`)
whenever the code can. Use a relative import only when there is no alternative, which means
importing a file from the same package. Samples, templates and other packages **must** use
the package name.

```ts
// Avoid, in samples/nextjs-template
import { GraphClient } from '../../packages/optimizely-cms-sdk/src/index.js';

// Prefer
import { GraphClient } from '@optimizely/cms-sdk';
```

### §3.3 Relative import paths

A relative import **must** end in `.js`, even though the source file is `.ts`. The packages
compile with `NodeNext` module resolution, and the published ESM build breaks without the
extension. Keep relative paths short. A `../../../` chain usually means the file is in the
wrong folder. Tests get one level more, since they sit in a `__test__` folder.

```ts
// Inside packages/optimizely-cms-sdk/src/graph/
import { toArray } from '../util/general.js';
```

### §3.4 Node built-ins

Import Node built-ins with the `node:` prefix, so it is clear the module is built in and not
a package.

```ts
// Avoid
import { readFile } from 'fs/promises';

// Prefer
import { readFile } from 'node:fs/promises';
```

### §3.5 Type-only imports

Use `import type` for imports that are only types. It shows at a glance which imports exist
only for the compiler. Re-exporting a type with `export type` also keeps it working in tools
that compile one file at a time, such as esbuild and SWC.

```ts
import type { ContentType } from '../model/contentTypes.js';
export type { ContentType } from '../model/contentTypes.js';
```

### §3.6 Few exports per module

Export only what is used outside the module. A module **should** expose few functions,
ideally one to three. Utility files (`src/util/`) and `index.ts` entry points, which
re-export a package's public API, are the exceptions.

### §3.7 Generic helpers

Helpers with nothing domain-specific in them, such as timeouts, retries or array helpers,
**should** live in the package's `src/util/` folder, not in a feature module. The folder is
always called `util`, never `utils`.

```ts
// Avoid, in src/shared/redis.ts
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  // ...
}

export async function getCachedPage(key: string) {
  return withTimeout(client.get(key), REDIS_TIMEOUT_MS);
}

// Prefer, in src/util/general.ts
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  // ...
}

// and in src/shared/redis.ts
import { withTimeout } from '../util/general.js';
```

### §3.8 Where types live

Keep types in the same folder as the code that uses them, either in the same file or in a
types file next to it (§3.10). A type moves to a shared folder only when several modules
need it.

### §3.9 Banned module syntax

Do not use `namespace`, `require` or `export let`. Use ES modules, and export a `const` or
a getter function instead of a variable that changes.

### §3.10 Large files

Avoid large files. When a file grows past about 300 lines, split it by the kind of code it
holds: types, helpers and the feature logic each get their own file in the same folder.
Generic helpers go to `src/util/` (§3.7). Constants stay at the top of the file that uses
them.

```text
// Avoid
src/graph/
└── client.ts          // 900 lines: types, helpers and the client

// Prefer
src/graph/
├── client.ts          // the client itself, with its constants
├── clientTypes.ts     // its types
└── clientHelpers.ts   // helpers specific to the client
```

### §3.11 Section separators

A file that holds several groups of code, generally once it passes about 150 lines,
**should** mark each group with a separator comment in capitals. Keep related functions
together under their separator.

```ts
// TYPES

type QueryOptions = { depth?: number; locale?: string };

// QUERY BUILDING

function buildFilter(input: FilterInput): GraphFilter {
  // ...
}

// RESPONSE PARSING

function parseItems(response: GraphResponse): Content[] {
  // ...
}
```

## 4. Functions

### §4.1 Function form

A named function whose body is a single expression **should** be a `const` arrow function.
A function with more than one statement **should** be a `function` declaration. Callbacks
are always arrow functions.

```ts
// Avoid
export function isPage(content: Content): boolean {
  return content.__typename === 'Page';
}

// Prefer
export const isPage = (content: Content): boolean => content.__typename === 'Page';

export function buildFilter(input: FilterInput): GraphFilter {
  const conditions = toConditions(input);
  return { _and: conditions };
}
```

### §4.2 Expression bodies

An arrow function with one expression **should** use an expression body, without braces or
`return`.

```ts
// Avoid
const ids = items.map(it => {
  return it.id;
});

// Prefer
const ids = items.map(it => it.id);
```

### §4.3 One job per function

A function **should** do one thing. If you need a comment to separate its sections, those
sections are probably functions.

### §4.4 Pure functions

Prefer pure functions: the same input gives the same output, with no side effects. Keep I/O
such as fetching, file access and logging at the edges, and keep the logic in between pure,
so it can be tested without mocks.

### §4.5 Parameters are not mutated

Do not mutate parameters. Return a new value instead. The exceptions are objects that
are meant to be changed through their properties: a `reduce` accumulator (`acc`) and an
ora `spinner`, whose text is set by assignment.

```ts
// Avoid
function addDefaults(options: Options) {
  options.timeout ??= DEFAULT_TIMEOUT;
  return options;
}

// Prefer
const withDefaults = (options: Options): Options => ({
  timeout: DEFAULT_TIMEOUT,
  ...options,
});
```

### §4.6 Options objects

Parameters beyond the main argument are usually a set of options for how it runs. Group
them in a single options object rather than spreading them across separate positional
parameters. Callers can then name what they pass, skip what they don't need, and new
options don't change the signature.

```ts
// Avoid
fetchContent(key, 'en', true, false);

// Prefer
fetchContent(key, { locale: 'en', preview: true });
```

### §4.7 Variable order

Group related variable declarations together, declare them in dependency order
(dependencies before the code that uses them), and separate the logical steps of a function
with a blank line.

```ts
// Avoid
const token = await getToken();
const baseUrl = options.url ?? DEFAULT_URL;
const headers = { Authorization: `Bearer ${token}` };
const url = new URL(path, baseUrl);
const response = await fetch(url, { headers });
return parseItems(await response.json());

// Prefer
const baseUrl = options.url ?? DEFAULT_URL;
const url = new URL(path, baseUrl);

const token = await getToken();
const headers = { Authorization: `Bearer ${token}` };

const response = await fetch(url, { headers });
return parseItems(await response.json());
```

### §4.8 Early returns

Handle the edge cases first and return early, rather than nesting the main path inside
`if` blocks.

```ts
// Avoid
function renderContent(content?: Content) {
  if (content) {
    const component = getComponent(content.__typename);
    if (component) {
      return component(content);
    }
  }
  return null;
}

// Prefer
function renderContent(content?: Content) {
  if (!content) return null;

  const component = getComponent(content.__typename);
  if (!component) return null;

  return component(content);
}
```

## 5. Types

### §5.1 Type aliases

Use `type` aliases for object shapes, unions and mapped types. Use `interface` only when you
need declaration merging, or when a class implements it.

### §5.2 Discriminated unions

Prefer discriminated unions to a set of optional flags. Invalid states then cannot be
represented.

```ts
// Avoid
type Result = { loading?: boolean; error?: string; data?: Content };

// Prefer
type Result =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'success'; data: Content };
```

### §5.3 No new any

Do not add new `any`. Use a specific type, or use `unknown` and narrow it. Where `any` is
unavoidable, for example in a test double, add a comment saying why.

### §5.4 Assertions

Type assertions (`as`) and non-null assertions (`!`) bypass the compiler. Prefer runtime
checks (`if`, `in`, `instanceof`, type guards). When an assertion is needed, add a comment
explaining why it is safe. Never use `<Type>value` syntax. Annotate object literals
(`const config: Config = {...}`) rather than asserting them (`{...} as Config`). Tests
may assert object literals to build deliberately invalid input, preferably `as never`
over `as any`.

```ts
// Avoid
const page = content as PageContent;
renderTitle(page.title!);

// Prefer
if (!isPage(content) || !content.title) return null;
renderTitle(content.title);
```

### §5.5 Suppressing type errors

Do not use `@ts-ignore`. In type tests, use `@ts-expect-error` with a comment naming the
error you expect.

### §5.6 Return types

Exported functions in the published packages **should** declare their return type. It keeps
the generated `.d.ts` files readable and stops a refactor from changing the public API by
accident. Leave out annotations that are obvious from the code.

### §5.7 Unions instead of enums

Use string literal unions instead of `enum`. Callers can pass a plain string (`'paas'`)
without importing anything, and unlike an enum, a union produces no runtime code.

```ts
// Avoid
enum Platform { SaaS = 'saas', PaaS = 'paas' }

// Prefer
type Platform = 'saas' | 'paas';
```

When the values are also needed at runtime, for example to validate input or list the
options, derive the union from an `as const` array:

```ts
export const PLATFORMS = ['saas', 'paas'] as const;
export type Platform = (typeof PLATFORMS)[number];

const isPlatform = (value: string): value is Platform =>
  PLATFORMS.some(it => it === value);
```

### §5.8 Optional values

Use optional properties and parameters (`timeout?: number`) rather than `| undefined`. Do
not include `null` or `undefined` in a reusable type alias. Add it where the type is used.

```ts
// Avoid
type QueryOptions = { locale: string | undefined };
type MaybeContent = Content | null;
function getItem(key: string): MaybeContent {}

// Prefer
type QueryOptions = { locale?: string };
function getItem(key: string): Content | null {}
```

### §5.9 Readonly data

Use `readonly` for data that is not meant to change, especially arrays and objects returned
to SDK users.

### §5.10 Array types

Use `T[]` for simple element types and `Array<T>` when the element type is complex
(`Array<string | number>`).

### §5.11 Simple types

Prefer the simplest type that works. Some repetition is better than a clever conditional
type no one can read. Complex types in the public API need a JSDoc example.

### §5.12 Return-only generics

Do not write generics whose type parameter appears only in the return type
(`get<T>(): T`). They are assertions in disguise.

## 6. Language features

### §6.1 const and let

Use `const` by default and `let` only when the variable is reassigned. Never use `var`.

### §6.2 Array methods

Use `map`, `filter`, `reduce` and `flatMap` to build values. Use `for...of` when the loop
exists for its side effects, or to `await` in sequence. Avoid `forEach`, and never pass it an
`async` callback, because nothing awaits it.

```ts
// Avoid
const keys: string[] = [];
for (const item of items) {
  if (item.visible) keys.push(item.key);
}

// Prefer
const keys = items.filter(it => it.visible).map(it => it.key);
```

### §6.3 Iterating objects

Do not use `for...in`. Use `Object.keys`, `Object.values` or `Object.entries`.

### §6.4 Braces

An `if` that fits on one line **should** have no braces. As soon as it takes more than one
line, it **must** have braces.

```ts
if (!content) return null;

if (isPreview) {
  url.searchParams.set('preview_token', token);
  url.searchParams.set('ver', version);
}
```

### §6.5 Ternaries

Do not nest ternaries more than one level deep. Use early returns or a lookup object
instead.

```ts
// Avoid
const color = isError ? chalk.red : isConflict ? chalk.yellow : isDone ? chalk.green : chalk.dim;

// Prefer
const STATUS_COLORS = { error: chalk.red, conflict: chalk.yellow, done: chalk.green };
const color = STATUS_COLORS[status] ?? chalk.dim;
```

### §6.6 Defaults

Use `??` for default values, not `||`. `||` also replaces `0`, `''` and `false`, which are
often valid values. `||` stays right for boolean logic, and where an empty string must
fall back too (such as an empty environment variable); mark the latter with an inline
`eslint-disable` comment.

```ts
// Avoid
const depth = options.depth || DEFAULT_DEPTH; // a depth of 0 becomes DEFAULT_DEPTH

// Prefer
const depth = options.depth ?? DEFAULT_DEPTH;
```

### §6.7 Async code

Use `async`/`await` rather than `.then()` chains. Every promise **must** be awaited or
returned. When a promise is deliberately not awaited, mark it with `void` and a comment.

```ts
// Avoid
function loadTitle(path: string) {
  return client.getContentByPath(path).then(items => items[0]?.title);
}

sendTelemetry(event);

// Prefer
async function loadTitle(path: string) {
  const items = await client.getContentByPath(path);
  return items[0]?.title;
}

void sendTelemetry(event); // telemetry must never delay rendering
```

### §6.8 Throwing errors

Throw `Error` instances, never strings. Use the package's own error class or a subclass of
it (`OptimizelyGraphError`, `OptimizelyReactError`, `OptimizelyCliError`), so callers can
tell SDK errors apart with `instanceof`.

### §6.9 Catching errors

Never leave a `catch` block empty. Handle the error, rethrow it, or comment why it is safe to
ignore. The caught value is `unknown`, so narrow it before reading its properties.

```ts
// Avoid
try {
  config = JSON.parse(raw);
} catch {}

// Prefer
try {
  config = JSON.parse(raw);
} catch (error) {
  const reason = error instanceof Error ? error.message : String(error);
  throw new OptimizelyCliError(`Invalid config file: ${reason}`);
}
```

### §6.10 Equality

Use `===` and `!==`. The exception is `== null`, which checks for both `null` and
`undefined`.

### §6.11 Switch statements

Every `switch` **must** end with a `default` case. In a `switch` over a union, the `default`
assigns the value to `never`, so adding a union member becomes a compile error until it is
handled.

```ts
function graphUrl(platform: Platform): string {
  switch (platform) {
    case 'saas':
      return SAAS_GRAPH_URL;
    case 'paas':
      return PAAS_GRAPH_URL;
    default: {
      const unhandled: never = platform;
      throw new OptimizelyGraphError(`Unknown platform: ${unhandled}`);
    }
  }
}
```

### §6.12 Classes

Prefer functions and plain objects to classes. When a class is the right tool, use `private`
rather than `#private`, `readonly` for fields assigned only in the constructor, and leave
out `public`. Declare fields in the class body, not as constructor parameter properties
(`constructor(private readonly x)`). The `erasableSyntaxOnly` compiler option rejects them,
along with `enum` and `namespace`.

### §6.13 Spread

Spread objects only into objects and arrays only into arrays. Later keys override earlier
ones, so put defaults first.

### §6.14 Type conversion

Convert with `String()`, `Boolean()` and `Number()` (then check for `NaN`). Do not use unary
`+` or `parseInt` for base-10 numbers.

```ts
// Avoid
const timeout = +process.env.GRAPH_TIMEOUT;
const port = parseInt(process.env.PORT);

// Prefer
const timeout = Number(process.env.GRAPH_TIMEOUT);
if (Number.isNaN(timeout)) throw new OptimizelyCliError('GRAPH_TIMEOUT must be a number');
```

### §6.15 Magic values

Give numbers and strings whose meaning isn't obvious a named constant (§2.1).
The constant may build its value from several numbers, which is often easier to
read than the result. Numbers used as keys in a type, such as the status codes
in an API response type, need no constant.

```ts
// Avoid
setTimeout(refreshToken, 300_000);

// Prefer
const TOKEN_REFRESH_MS = 5 * 60 * 1000;
setTimeout(refreshToken, TOKEN_REFRESH_MS);
```

### §6.16 Console output

Library code (`optimizely-cms-sdk`) **should** not call `console` directly, except for
deliberate user-facing warnings. The CLI and `create-app` may write to the console.

### §6.17 Leftover debugging

Never commit `debugger` statements or commented-out code.

## 7. Comments

### §7.1 JSDoc

Exports that are part of a package's public API **must** have a JSDoc comment. Other
exported functions **should** have one. The first line says what the thing does or returns.
Examples and longer text are only for the public API. oclif command classes need none:
their `description` documents them. Neither do the methods of an exported object; the
object's own JSDoc covers them.

```ts
/** Returns the content item at the given path, or `null` if there is none. */
export async function getContentByPath(path: string): Promise<Content | null> {
  // ...
}
```

### §7.2 Explanations go inline

JSDoc is for callers. Explanations of how or why something works go in a `//` comment next
to the code they explain, not in the JSDoc.

```ts
// Avoid
/**
 * Returns the cache key for a content type query. The platform is part of the key
 * because SaaS and PaaS build different queries for the same type, so without it
 * they would share one cached query.
 */
export function createCacheKey(contentType: string, options: QueryOptions): string {
  const depth = options.depth ?? DEFAULT_DEPTH;
  return [contentType, options.platform, depth].join(':');
}

// Prefer
/** Returns the cache key for a content type query. */
export function createCacheKey(contentType: string, options: QueryOptions): string {
  const depth = options.depth ?? DEFAULT_DEPTH;
  // SaaS and PaaS build different queries for the same type, so they can't share a key
  return [contentType, options.platform, depth].join(':');
}
```

### §7.3 What a comment is for

A comment earns its place by saying something the code cannot: a non-obvious constraint, a
dependency on another file, or a line that looks wrong but isn't. Do not restate the code,
explain framework behaviour, or tell the story of how the code got its current shape. One
line is usually enough.

```ts
// Avoid
// The PaaS platform adapter
export const paasPlatform: PlatformAdapter = {
  // ...
};

// Prefer
// Copies the SaaS hooks rather than spreading them, so SaaS changes don't reach PaaS
export const paasPlatform: PlatformAdapter = {
  // ...
};
```

### §7.4 Param and return tags

Do not repeat types in `@param` or `@returns`. Add `@param` only when a parameter needs an
explanation the name does not give.

### §7.5 TODOs

A `TODO` **should** link to a Jira ticket when there is one:
`// TODO(CMS-12345): remove after Graph v3`.

## 8. Tests

### §8.1 Test location

Tests use [Vitest](https://vitest.dev). Put them in a `__test__/` folder next to the code
they test.

```text
src/graph/
├── __test__/
│   └── createQuery.test.ts
└── createQuery.ts
```

### §8.2 Test file names

Name test files `<module>.test.ts`, or `<module>.test.tsx` for React components. Name
type-level tests `<module>.test-d.ts`.

### §8.3 No network or processes

Tests **must** not use the network or run external processes such as `git`. Mock `fetch`
and `node:child_process`, and drive each branch through the mocked result. Real file I/O in
a temporary directory is fine.

### §8.4 Test names

A test name describes the behaviour, not the implementation:
`it('returns null when the path does not exist')`.

### §8.5 PaaS snapshot

Changes to PaaS queries show up in the `__test__/paasContract.test.ts` snapshot. Update it
only when the PaaS change is intended (see
[DEVELOPMENT.md](./DEVELOPMENT.md#cms-saas-and-paas)).

## 9. Package-specific rules

### §9.1 CLI output

Red is for errors only. Things that need attention but are not failures, such as conflicts
or skipped items, are yellow. Success is green, and secondary information is dim.

### §9.2 SaaS and PaaS

Anything that differs between the platforms goes through the platform adapter. See
[DEVELOPMENT.md](./DEVELOPMENT.md#cms-saas-and-paas).

### §9.3 React components

A component lives in a `PascalCase.tsx` file named after it (§2.8), and its props type is
named `<Component>Props`. Custom hooks start with `use`. Add `'use client'` only to files
that need client-only features such as state, effects or browser APIs, so everything else
can render on the server.

```tsx
'use client';

type FormStepProps = { step: FormStepContent };

export function FormStep({ step }: FormStepProps) {
  const [isVisible, setIsVisible] = useState(true);
  // ...
}
```

## 10. Changing this guide

Propose changes in a pull request that edits this file. A good rule prevents a real bug or
review argument, and comes with an example of what to avoid and what to prefer.

When a tool's config (Prettier, TypeScript, a linter) can enforce a rule, the rule **must**
be enforced there, in the same pull request. It **must** still have a section in this file
explaining the rule and why it exists, since the config only says what is enforced. Where
the config format allows comments, point the setting at its section (`// CODE_STYLE §5.3`).
