// @ts-check
// Each rule points at the CODE_STYLE.md section it enforces (§10).
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import checkFile from 'eslint-plugin-check-file';
import jsdoc from 'eslint-plugin-jsdoc';
import preferArrowFunctions from 'eslint-plugin-prefer-arrow-functions';
import tseslint from 'typescript-eslint';

// Switch to 'error' once the existing code follows the guide
const LEVEL = 'warn';

const SOURCE_FILES = ['packages/*/src/**/*.{ts,tsx}'];
const UNPREFIXED_BUILTINS = builtinModules.filter(
  name => !name.startsWith('node:') && !name.startsWith('_'),
);
const TEST_FILES = [
  'packages/*/src/**/__test__/**',
  'packages/*/src/**/*.test.{ts,tsx}',
  'packages/*/src/**/*.test-d.ts',
];
const FRAMEWORK_DEFAULT_EXPORT_FILES = [
  'packages/optimizely-cms-cli/src/commands/**',
  'packages/optimizely-cms-cli/src/hooks/**',
  'packages/optimizely-cms-hosting/src/astro/cacheProvider.ts',
  'packages/optimizely-cms-hosting/src/nextjs/cacheHandler.ts',
];

// TYPES

/** @typedef {{ selector: string; message: string }} RestrictedSyntax */

// RESTRICTED SYNTAX

/** @type {Record<string, RestrictedSyntax>} */
const RESTRICTED_SYNTAX = {
  defaultExport: {
    selector: 'ExportDefaultDeclaration, ExportSpecifier[exported.name="default"]',
    message: 'Use a named export (§3.1).',
  },
  exportLet: {
    selector: 'ExportNamedDeclaration > VariableDeclaration[kind="let"]',
    message: 'Export a const or a getter function instead of `export let` (§3.9).',
  },
  enum: {
    selector: 'TSEnumDeclaration',
    message: 'Use a string literal union instead of an enum (§5.7).',
  },
  forEach: {
    selector: 'CallExpression[callee.property.name="forEach"]',
    message:
      'Use map/filter/reduce to build values, or for...of for side effects (§6.2).',
  },
  forIn: {
    selector: 'ForInStatement',
    message: 'Use Object.keys, Object.values or Object.entries (§6.3).',
  },
  nestedTernary: {
    selector: 'ConditionalExpression > ConditionalExpression > ConditionalExpression',
    message: 'Do not nest ternaries more than one level deep (§6.5).',
  },
  then: {
    selector: 'CallExpression[callee.property.name="then"]',
    message: 'Use async/await instead of .then() (§6.7).',
  },
  genericError: {
    selector: 'ThrowStatement > NewExpression[callee.name="Error"]',
    message: "Throw the package's own error class (§6.8).",
  },
  privateField: {
    selector: 'PrivateIdentifier',
    message: 'Use `private` instead of `#private` (§6.12).',
  },
  parseIntBase10: {
    selector:
      'CallExpression[callee.name="parseInt"][arguments.length=1], CallExpression[callee.name="parseInt"][arguments.1.value=10]',
    message: 'Use Number() and check for NaN (§6.14).',
  },
};

/**
 * Builds the no-restricted-syntax rule, leaving out the given entries.
 * @returns {import('eslint').Linter.RuleEntry}
 */
const restrictedSyntax = (/** @type {string[]} */ except = []) => [
  LEVEL,
  ...Object.entries(RESTRICTED_SYNTAX)
    .filter(([name]) => !except.includes(name))
    .map(([, entry]) => entry),
];

// RESTRICTED IMPORTS

/**
 * Builds the no-restricted-imports rule, allowing relative paths up to `maxDepth` levels up.
 * @returns {import('eslint').Linter.RuleEntry}
 */
const restrictedImports = (maxDepth = 2) => [
  LEVEL,
  {
    paths: UNPREFIXED_BUILTINS.map(name => ({
      name,
      message: `Import Node built-ins with the node: prefix: 'node:${name}' (§3.4).`,
    })),
    patterns: [
      {
        group: ['**/packages/*/src/**', '**/optimizely-cms-*/src/**'],
        message: 'Import other packages by package name (§3.2).',
      },
      {
        group: [`${'../'.repeat(maxDepth + 1)}**`],
        message: 'Keep relative paths short (§3.3).',
      },
      {
        group: ['**/utils', '**/utils/**'],
        message: 'The helper folder is called util, not utils (§3.7).',
      },
    ],
  },
];

// NAMING

/** @type {import('eslint').Linter.RuleEntry} */
const NAMING_CONVENTION = [
  LEVEL,
  // §2.1, §2.3 (strict formats reject consecutive capitals), §2.7
  {
    selector: 'default',
    format: ['strictCamelCase'],
    leadingUnderscore: 'forbid',
    trailingUnderscore: 'forbid',
  },
  { selector: 'import', format: null },
  {
    selector: ['objectLiteralProperty', 'typeProperty', 'objectLiteralMethod'],
    format: null,
  },
  {
    selector: 'variable',
    modifiers: ['const', 'global'],
    format: ['strictCamelCase', 'StrictPascalCase', 'UPPER_CASE'],
  },
  { selector: 'variable', format: ['strictCamelCase', 'StrictPascalCase'] },
  { selector: 'variable', modifiers: ['destructured'], format: null },
  { selector: 'function', format: ['strictCamelCase', 'StrictPascalCase'] },
  { selector: 'parameter', format: ['strictCamelCase', 'StrictPascalCase'] },
  {
    selector: ['parameter', 'variable'],
    filter: { regex: '^_$', match: true },
    format: null,
  },
  {
    selector: 'classProperty',
    modifiers: ['static', 'readonly'],
    format: ['strictCamelCase', 'UPPER_CASE'],
  },
  // §2.4
  {
    selector: 'typeLike',
    format: ['StrictPascalCase'],
    custom: { regex: '^I[A-Z]', match: false },
  },
  // §2.6
  {
    selector: 'typeParameter',
    format: ['PascalCase'], // `TElement` is not StrictPascalCase
    custom: { regex: '^T([A-Z][a-zA-Z0-9]*)?$', match: true },
  },
  // §2.5
  {
    selector: 'variable',
    types: ['boolean'],
    format: ['StrictPascalCase'],
    prefix: ['is', 'has', 'can', 'should'],
  },
  { selector: 'variable', types: ['boolean'], modifiers: ['destructured'], format: null },
  // UPPER_CASE constants keep their name, as `DEFAULT_EXPAND_CONTRACTS`
  {
    selector: 'variable',
    types: ['boolean'],
    modifiers: ['const', 'global'],
    filter: { regex: '^[A-Z][A-Z0-9_]*$', match: true },
    format: ['UPPER_CASE'],
  },
];

// MAGIC NUMBERS

const ARITHMETIC = new Set(['BinaryExpression', 'UnaryExpression']);

/** Whether a number is only an operand in a `const` initializer, as `const DAY_MS = 24 * 60 * 60 * 1000`. */
function isInConstArithmetic(/** @type {any} */ node) {
  let current = node;
  while (ARITHMETIC.has(current.parent?.type)) current = current.parent;

  const declarator = current.parent;
  return (
    current !== node &&
    declarator?.type === 'VariableDeclarator' &&
    declarator.parent.kind === 'const'
  );
}

/** Whether a number is the key of a type member, as the status codes in an API response type. */
const isTypeMemberKey = (/** @type {any} */ node) =>
  node.parent?.type === 'TSPropertySignature' && node.parent.key === node;

// The plugin's declared type omits `rules`, which it has at runtime
const tseslintRules = /** @type {Record<string, import('eslint').Rule.RuleModule>} */ (
  Reflect.get(tseslint.plugin, 'rules')
);
const baseNoMagicNumbers = tseslintRules['no-magic-numbers'];

// §6.15: typescript-eslint's no-magic-numbers, which has no option to allow arithmetic in a const
/** @type {import('eslint').Rule.RuleModule} */
const noMagicNumbers = {
  meta: baseNoMagicNumbers.meta,
  create: context =>
    baseNoMagicNumbers.create(
      Object.create(context, {
        report: {
          value: (/** @type {any} */ descriptor) =>
            isInConstArithmetic(descriptor.node) ||
            isTypeMemberKey(descriptor.node) ||
            context.report(descriptor),
        },
      }),
    ),
};

// CONFIG

export default defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/node_modules/**',
    'packages/*/src/bin/**',
    'packages/optimizely-cms-cli/src/service/apiSchema/openapi-schema-types.ts',
  ]),
  {
    files: SOURCE_FILES,
    extends: [prettier],
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'check-file': checkFile,
      jsdoc,
      'prefer-arrow-functions': preferArrowFunctions,
      local: { rules: { 'no-magic-numbers': noMagicNumbers } },
    },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: [
          './packages/optimizely-cms-sdk/tsconfig.json',
          './packages/optimizely-cms-hosting/tsconfig.json',
          './packages/optimizely-cms-cli/tsconfig.eslint.json',
          './packages/optimizely-cms-create-app/tsconfig.eslint.json',
        ],
        tsconfigRootDir: fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    rules: {
      // 2. Naming
      '@typescript-eslint/naming-convention': NAMING_CONVENTION,
      'check-file/filename-naming-convention': [
        LEVEL,
        {
          // §2.8
          'packages/*/src/**/*.ts': 'CAMEL_CASE',
          'packages/*/src/**/*.tsx': '+([a-zA-Z])*([a-zA-Z0-9])',
        },
        { ignoreMiddleExtensions: true },
      ],

      // 3. Modules, imports and exports
      'no-restricted-syntax': restrictedSyntax(),
      'no-restricted-imports': restrictedImports(),
      '@typescript-eslint/consistent-type-imports': [
        LEVEL,
        { fixStyle: 'separate-type-imports' },
      ], // §3.5
      '@typescript-eslint/consistent-type-exports': LEVEL, // §3.5
      '@typescript-eslint/no-namespace': LEVEL, // §3.9
      '@typescript-eslint/no-require-imports': LEVEL, // §3.9
      'max-lines': [LEVEL, { max: 300, skipBlankLines: true, skipComments: true }], // §3.10

      // 4. Functions
      'prefer-arrow-functions/prefer-arrow-functions': [
        LEVEL,
        { singleReturnOnly: true, returnStyle: 'implicit', allowObjectProperties: true },
      ], // §4.1
      'arrow-body-style': [LEVEL, 'as-needed'], // §4.2
      'no-param-reassign': [
        LEVEL,
        { props: true, ignorePropertyModificationsFor: ['acc', 'spinner'] },
      ], // §4.5
      '@typescript-eslint/max-params': [LEVEL, { max: 3 }], // §4.6
      'no-else-return': LEVEL, // §4.8
      'no-lonely-if': LEVEL, // §4.8

      // 5. Types
      '@typescript-eslint/consistent-type-definitions': [LEVEL, 'type'], // §5.1
      '@typescript-eslint/no-explicit-any': LEVEL, // §5.3
      '@typescript-eslint/consistent-type-assertions': [
        LEVEL,
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'never' },
      ], // §5.4
      '@typescript-eslint/no-non-null-assertion': LEVEL, // §5.4
      '@typescript-eslint/ban-ts-comment': [
        LEVEL,
        {
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-expect-error': 'allow-with-description',
        },
      ], // §5.5
      '@typescript-eslint/explicit-module-boundary-types': LEVEL, // §5.6
      '@typescript-eslint/array-type': [LEVEL, { default: 'array-simple' }], // §5.10
      '@typescript-eslint/no-unnecessary-type-parameters': LEVEL, // §5.12

      // 6. Language features
      'prefer-const': LEVEL, // §6.1
      'no-var': LEVEL, // §6.1
      curly: [LEVEL, 'multi-line'], // §6.4
      '@typescript-eslint/prefer-nullish-coalescing': [
        LEVEL,
        { ignorePrimitives: { boolean: true } },
      ], // §6.6
      '@typescript-eslint/no-floating-promises': LEVEL, // §6.7
      '@typescript-eslint/no-misused-promises': LEVEL, // §6.2, §6.7
      '@typescript-eslint/only-throw-error': LEVEL, // §6.8
      'no-empty': LEVEL, // §6.9
      '@typescript-eslint/use-unknown-in-catch-callback-variable': LEVEL, // §6.9
      eqeqeq: [LEVEL, 'always', { null: 'ignore' }], // §6.10
      'default-case': LEVEL, // §6.11
      '@typescript-eslint/switch-exhaustiveness-check': [
        LEVEL,
        { requireDefaultForNonUnion: true, considerDefaultExhaustiveForUnions: false },
      ], // §6.11
      '@typescript-eslint/explicit-member-accessibility': [
        LEVEL,
        { accessibility: 'no-public' },
      ], // §6.12
      '@typescript-eslint/prefer-readonly': LEVEL, // §5.9, §6.12
      '@typescript-eslint/no-misused-spread': LEVEL, // §6.13
      'no-implicit-coercion': [LEVEL, { boolean: false }], // §6.14
      'local/no-magic-numbers': [
        LEVEL,
        {
          ignore: [-1, 0, 1, 2],
          ignoreArrayIndexes: true,
          ignoreDefaultValues: true,
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
        },
      ], // §6.15
      'no-debugger': LEVEL, // §6.17

      // 7. Comments
      'jsdoc/require-jsdoc': [
        LEVEL,
        {
          // The fixer inserts empty /** */ blocks
          enableFixer: false,
          publicOnly: true,
          // Arrow methods of exported objects are covered by the object's doc
          contexts: ['VariableDeclarator > ArrowFunctionExpression'],
          require: {
            ClassDeclaration: true,
            FunctionDeclaration: true,
            FunctionExpression: true,
          },
        },
      ], // §7.1
      'jsdoc/no-types': LEVEL, // §7.4
    },
  },
  {
    files: ['packages/optimizely-cms-sdk/src/**/*.{ts,tsx}'],
    ignores: TEST_FILES,
    rules: {
      'no-console': [LEVEL, { allow: ['warn'] }], // §6.16
    },
  },
  {
    files: ['packages/optimizely-cms-cli/src/commands/**/*.ts'],
    ignores: TEST_FILES,
    rules: {
      'check-file/filename-naming-convention': [
        LEVEL,
        { 'packages/optimizely-cms-cli/src/commands/**/*.ts': 'KEBAB_CASE' },
        { ignoreMiddleExtensions: true },
      ], // §2.8
      'jsdoc/require-jsdoc': 'off', // §7.1: oclif's `description` documents a command
    },
  },
  {
    files: FRAMEWORK_DEFAULT_EXPORT_FILES,
    rules: {
      'no-restricted-syntax': restrictedSyntax(['defaultExport']), // §3.1
    },
  },
  {
    files: TEST_FILES,
    rules: {
      'check-file/folder-match-with-fex': [
        LEVEL,
        { '*.test.{ts,tsx}': '**/__test__/', '*.test-d.ts': '**/__test__/' },
      ], // §8.1
      'no-restricted-syntax': restrictedSyntax(['genericError']),
      'no-restricted-imports': restrictedImports(3), // §3.3: tests sit one folder deeper
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/consistent-type-assertions': [
        LEVEL,
        { assertionStyle: 'as', objectLiteralTypeAssertions: 'allow' },
      ], // §5.4: invalid input
      'local/no-magic-numbers': 'off',
      'jsdoc/require-jsdoc': 'off',
      'max-lines': 'off',
    },
  },
]);
