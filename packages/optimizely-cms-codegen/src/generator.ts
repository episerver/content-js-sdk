import fg from 'fast-glob';
import fs from 'node:fs/promises';
import ts from 'typescript';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { matchComponents, REGISTRY_NAMES, type ParsedFile } from './match.js';
import type { FileData, RegistryData } from './types.js';

/**
 * Folder for registry.ts: `src` (Vite, Next with src), else `app` (Next without src), else the root.
 * global.d.ts always goes in the root. Both files are meant to be committed.
 */
export async function registryDir(root: string) {
  for (const dir of ['src', 'app']) {
    if (
      await fs.stat(path.join(root, dir)).then(
        s => s.isDirectory(),
        () => false,
      )
    )
      return path.join(root, dir);
  }
  return root;
}

// ============================================================================
// Config Loading
// ============================================================================

let loadCount = 0;

/**
 * Load optimizely.config.mjs from project root.
 * Returns null if config doesn't exist. Errors in the config itself are thrown.
 */
export async function loadConfig(root: string) {
  const configPath = path.join(root, 'optimizely.config.mjs');

  try {
    await fs.access(configPath);
  } catch {
    return null;
  }

  // Query string busts Node's import cache so watch mode sees config edits.
  const config = await import(
    `${pathToFileURL(configPath).href}?t=${Date.now()}-${loadCount++}`
  );
  return config.default ?? null;
}

// ============================================================================
// Component Scanning
// ============================================================================

/**
 * Validate glob patterns are strings and relative paths
 */
function validatePatterns(patterns: unknown, warnings: string[] = []): string[] {
  // Trimmed, and blank entries dropped, like the CLI does with the same config.
  const normalized = (Array.isArray(patterns) ? patterns : [patterns])
    .map(p => (typeof p === 'string' ? p.trim() : p))
    .filter(p => p !== '');

  const validated = normalized.filter((p): p is string => {
    if (typeof p !== 'string') {
      warnings.push(`Skipping non-string pattern: ${typeof p}`);
      return false;
    }
    if (path.isAbsolute(p)) {
      warnings.push(`Skipping absolute path pattern: ${p}`);
      return false;
    }
    return true;
  });

  if (validated.length === 0) {
    throw new Error('No valid component patterns found in config');
  }

  return validated;
}

/**
 * Scan for component files using glob patterns from config.
 * Returns absolute file paths.
 */
export async function scanComponents(
  root: string,
  loaded?: Awaited<ReturnType<typeof loadConfig>>,
  warnings: string[] = [],
): Promise<string[]> {
  const config = loaded === undefined ? await loadConfig(root) : loaded;
  if (!config?.components) return [];

  return fg(validatePatterns(config.components, warnings), {
    cwd: root,
    absolute: true,
    ignore: SCAN_IGNORES,
  });
}

/**
 * What a watcher should watch: the config's `components` globs (`!x` entries split out as `excluded`).
 * Uses the same pattern rules as scanComponents, so the watcher and generator never disagree.
 */
export async function watchTargets(root: string) {
  const config = await loadConfig(root).catch(() => null);
  const globs = config?.components ? validatePatterns(config.components) : [];
  return {
    patterns: globs.filter(g => !g.startsWith('!')),
    excluded: globs.filter(g => g.startsWith('!')).map(g => g.slice(1)),
  };
}

// Build output and tool folders; dot folders (`.next`, `.turbo`, `.vercel`) are skipped by the globs and listed here for the watcher.
export const IGNORED_DIRS = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/out/**',
  '**/coverage/**',
  '**/.*/**',
];

/** Never scanned or watched: build output, declaration files and generated registries. */
export const SCAN_IGNORES = [...IGNORED_DIRS, '**/*.d.ts', '**/registry.ts'];

// ============================================================================
// Source Parsing
// Files are parsed (not run) with the TypeScript parser; only top-level statements are read.
// ============================================================================

// baseTypes whose keys are valid entries in `mayContainTypes`
const MAY_CONTAIN_BASE_TYPES = new Set(['_page', '_experience', '_folder']);

const hasModifier = (node: ts.Node, kind: ts.SyntaxKind) =>
  ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some(m => m.kind === kind);

/** The text of a string literal, or undefined for anything else. */
const stringValue = (node?: ts.Expression) =>
  node && ts.isStringLiteralLike(node) ? node.text : undefined;

/** The object literal passed to `contentType({...})`, `displayTemplate({...})`, etc. */
function callObject(init?: ts.Expression): ts.ObjectLiteralExpression | undefined {
  while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)))
    init = init.expression;
  if (!init || !ts.isCallExpression(init)) return;
  let arg = init.arguments[0];
  while (arg && (ts.isAsExpression(arg) || ts.isSatisfiesExpression(arg)))
    arg = arg.expression;
  return arg && ts.isObjectLiteralExpression(arg) ? arg : undefined;
}

/** The function name in `fn({...})`, or undefined when the initializer is not a plain call. */
function calleeName(init?: ts.Expression): string | undefined {
  while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)))
    init = init.expression;
  return init && ts.isCallExpression(init) && ts.isIdentifier(init.expression) ?
      init.expression.text
    : undefined;
}

/** A top-level string property of an object literal. */
function prop(
  obj: ts.ObjectLiteralExpression | undefined,
  name: string,
): string | undefined {
  for (const p of obj?.properties ?? []) {
    if (
      ts.isPropertyAssignment(p) &&
      (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) &&
      p.name.text === name
    ) {
      return stringValue(p.initializer);
    }
  }
}

/**
 * Extract all relevant data from a source file in one pass.
 * shortcut: only string literal values are read, so `key: SOME_CONST` is not found; add same-file constant lookup if that shows up.
 */
function parseFileContent(content: string, fileName: string): FileData {
  const data: FileData = {
    contentTypeNames: [],
    contractNames: [],
    displayTemplateNames: [],
    keys: [],
    templates: [],
    imports: new Set(),
    hasDefaultExport: false,
    hasTags: false,
  };
  const source = ts.createSourceFile(fileName, content, ts.ScriptTarget.Latest);
  // Top-level variables by local name, and what the file exports as `[exportedName, localName]`.
  // `export { A as B }` is resolved after the loop, so it works wherever it sits in the file.
  const locals = new Map<string, ts.VariableDeclaration>();
  const exported: [string, string][] = [];

  for (const node of source.statements) {
    if (ts.isImportDeclaration(node)) {
      const bindings = node.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements)
          data.imports.add((el.propertyName ?? el.name).text);
      }
    } else if (ts.isExportAssignment(node)) {
      data.hasDefaultExport ||= !node.isExportEquals;
    } else if (ts.isExportDeclaration(node)) {
      const named = node.exportClause;
      // shortcut: `export { X } from './other'` is not followed; upgrade if re-exported content types show up.
      if (named && ts.isNamedExports(named) && !node.moduleSpecifier) {
        for (const e of named.elements) {
          if (e.name.text === 'default') data.hasDefaultExport = true;
          else exported.push([e.name.text, (e.propertyName ?? e.name).text]);
        }
      } else if (
        named &&
        ts.isNamedExports(named) &&
        named.elements.some(e => e.name.text === 'default')
      ) {
        data.hasDefaultExport = true;
      }
    } else if (
      (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
      hasModifier(node, ts.SyntaxKind.ExportKeyword) &&
      hasModifier(node, ts.SyntaxKind.DefaultKeyword)
    ) {
      data.hasDefaultExport = true;
    } else if (ts.isVariableStatement(node)) {
      const isExported = hasModifier(node, ts.SyntaxKind.ExportKeyword);
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        locals.set(decl.name.text, decl);
        if (isExported) exported.push([decl.name.text, decl.name.text]);
      }
    }
  }

  // `name` is what other files import; the declaration may have a different local name.
  for (const [name, local] of exported) {
    const decl = locals.get(local);
    if (!decl) continue;
    if (name === 'tag') {
      data.tag = stringValue(decl.initializer);
      data.badTag = data.tag === undefined;
    } else if (name === 'tags') data.hasTags = true;
    else {
      // What the variable is assigned decides its kind; the name suffix is the fallback.
      const callee = calleeName(decl.initializer);
      const known =
        callee === 'displayTemplate' || callee === 'contract' || callee === 'contentType';
      const isTemplate =
        callee === 'displayTemplate' || (!known && name.endsWith('DisplayTemplate'));
      const isContract = callee === 'contract' || (!known && name.endsWith('Contract'));
      const isContentType =
        callee === 'contentType' || (!known && name.endsWith('ContentType'));
      if (!isTemplate && !isContract && !isContentType) continue;

      const obj = callObject(decl.initializer);
      if (isTemplate) {
        data.displayTemplateNames.push(name);
        data.templates.push({
          name,
          contentType: prop(obj, 'contentType'),
          tag: prop(obj, 'tag'),
        });
        continue;
      }
      (isContentType ? data.contentTypeNames : data.contractNames).push(name);
      const key = prop(obj, 'key');
      if (key)
        data.keys.push({ name, key, baseType: prop(obj, 'baseType'), isContentType });
    }
  }

  return data;
}

// ============================================================================
// Import Path Resolution
// ============================================================================

/**
 * Convert absolute file path to relative import path for registry.
 * Normalizes Windows paths and adds ./ prefix.
 */
function resolveImportPath(file: string, registryFile: string): string {
  return path
    .relative(path.dirname(registryFile), file)
    .replace(/\\/g, '/')
    .replace(/\.tsx?$/, '')
    .replace(/^(?!\.\.?\/)/, './');
}

// ============================================================================
// Registry Generation
// ============================================================================

/**
 * Read and parse all component files in parallel.
 * Returns parsed data for both registry and type generation.
 */
async function parseAllFiles(
  files: string[],
  registryFile: string,
  root: string,
  warnings: string[],
): Promise<RegistryData> {
  const data: RegistryData = {
    imports: [],
    contentTypes: [],
    contracts: [],
    displayTemplates: [],
    contentTypeKeys: new Set(),
    mayContainKeys: new Set(),
    components: [],
    missingComponents: [],
    react: files.some(f => /\.[jt]sx$/.test(f)),
  };
  const typeKeys = new Map<string, string>(); // content type export name -> key
  const templates = new Map<string, FileData['templates'][number]>();
  const exportedBy = new Map<string, string>(); // exported name -> file

  // Sorted, so which duplicate wins does not depend on glob order.
  const sorted = [...files].sort();
  const contents = await Promise.all(sorted.map(file => fs.readFile(file, 'utf-8')));

  const parsedList = sorted.map((file, i) => parseFileContent(contents[i], file));
  // Exported names that would clash with the registry's own declarations get an alias in the generated file.
  const allNames = new Set(
    parsedList.flatMap(p => [
      ...p.contentTypeNames,
      ...p.displayTemplateNames,
      ...p.contractNames,
    ]),
  );
  const localName = (name: string) => {
    if (!REGISTRY_NAMES.includes(name)) return name;
    let alias = `${name}_`;
    while (REGISTRY_NAMES.includes(alias) || allNames.has(alias)) alias += '_';
    return alias;
  };

  const parsedFiles: ParsedFile[] = sorted.map((file, i) => {
    const parsed = parsedList[i];
    const importPath = resolveImportPath(file, registryFile);
    const importItems = [
      ...parsed.contentTypeNames,
      ...parsed.displayTemplateNames,
      ...parsed.contractNames,
    ];
    for (const name of importItems) {
      const other = exportedBy.get(name);
      if (other) {
        throw new Error(
          `'${name}' is exported by both ${path.relative(root, other)} and ${path.relative(root, file)}. Rename one.`,
        );
      }
      exportedBy.set(name, file);
    }
    data.contentTypes.push(...parsed.contentTypeNames.map(localName));
    data.displayTemplates.push(...parsed.displayTemplateNames.map(localName));
    data.contracts.push(...parsed.contractNames.map(localName));

    for (const { name, key, baseType, isContentType } of parsed.keys) {
      data.contentTypeKeys.add(key);
      if (isContentType) typeKeys.set(name, key);
      if (isContentType && baseType && MAY_CONTAIN_BASE_TYPES.has(baseType)) {
        data.mayContainKeys.add(key);
      }
    }
    for (const t of parsed.templates) templates.set(t.name, t);

    if (importItems.length > 0) {
      const specifiers = importItems.map(name =>
        localName(name) === name ? name : `${name} as ${localName(name)}`,
      );
      data.imports.push(`import { ${specifiers.join(', ')} } from '${importPath}';`);
    }
    return { file, parsed, importPath };
  });

  warnings.push(...matchComponents(parsedFiles, typeKeys, templates, data, root));
  return data;
}

/**
 * Generate registry.ts file content.
 * Imports all content types, contracts, and display templates.
 * Exports arrays and init function for registration.
 */
function buildRegistryContent(data: RegistryData): string {
  // Add SDK imports and the built-in BlankExperience and BlankSection content types at beginning
  // React setup is needed for .tsx/.jsx files, and whenever a component was matched (a .ts file can return createElement(...)).
  const hasComponents = data.react || data.components.length > 0;
  const imports = [
    `import { BlankExperienceContentType, BlankSectionContentType, initContentTypeRegistry, initDisplayTemplateRegistry } from '@optimizely/cms-sdk';`,
    ...(hasComponents ?
      [
        `import type { ComponentType } from 'react';`,
        `import { initReactComponentRegistry } from '@optimizely/cms-sdk/react/server';`,
      ]
    : []),
    ...data.imports,
  ];

  const contentTypes = [
    'BlankExperienceContentType',
    'BlankSectionContentType',
    ...data.contentTypes,
    ...data.contracts,
  ];

  return `// @generated – do not edit

${imports.join('\n')}

// Content types to register
export const contentTypes = [
${contentTypes.map((t: string) => `  ${t},`).join('\n')}
]

// Display templates to register
export const displayTemplates = [
${data.displayTemplates.map((t: string) => `  ${t},`).join('\n')}
];

${
  hasComponents ?
    `// React components by content type key
export const components = {
${data.components
  .map(
    c =>
      `  '${q(c.slot)}': ${c.tags ? `{ default: ${c.local}, tags: ${c.tags} }` : c.local},`,
  )
  .join('\n')}
};

// Initialize registries. \`extraComponents\` adds or overrides components, such as ones without a content type.
export function initRegistry(
  extraComponents: Record<string, ComponentType<any> | { default?: ComponentType<any>; tags: Record<string, ComponentType<any>> }> = {},
) {
  initContentTypeRegistry(contentTypes);
  initDisplayTemplateRegistry(displayTemplates);
  initReactComponentRegistry({ resolver: { ...components, ...extraComponents } });
}`
  : `// Initialize registries
export function initRegistry() {
  initContentTypeRegistry(contentTypes);
  initDisplayTemplateRegistry(displayTemplates);
}`
}
`;
}

// ============================================================================
// Type Declaration Generation
// ============================================================================

/**
 * Generate global.d.ts type declarations.
 * Augments ContentTypeRegistry, PropertyGroupRegistry, and MayContainRegistry interfaces.
 */
const q = (key: string) => JSON.stringify(key).slice(1, -1).replace(/'/g, "\\'");

function buildTypesContent(
  contentTypeKeys: Set<string>,
  propertyGroupKeys: Set<string>,
  mayContainKeys: Set<string>,
): string {
  const sortedContentTypes = Array.from(contentTypeKeys).sort();
  const sortedPropertyGroups = Array.from(propertyGroupKeys).sort();
  const sortedMayContain = Array.from(mayContainKeys).sort();

  return `// @generated – do not edit

declare module '@optimizely/cms-sdk' {
  export interface ContentTypeRegistry {
${sortedContentTypes.map(key => `    '${q(key)}': string;`).join('\n')}
  }

  export interface PropertyGroupRegistry {
${sortedPropertyGroups.map(key => `    '${q(key)}': string;`).join('\n')}
  }

  export interface MayContainRegistry {
${sortedMayContain.map(key => `    '${q(key)}': string;`).join('\n')}
  }
}

export {};
`;
}

// ============================================================================
// Main Entry Point
// ============================================================================

// Skipping identical writes stops a watch loop when a glob also matches the output.
// Writes go to a temp file first, so a bundler never reads a half-written file.
// Returns true when the file differs from `content`; with `check` nothing is written.
async function writeIfChanged(file: string, content: string, check: boolean) {
  const existing = await fs.readFile(file, 'utf-8').catch(() => null);
  // Line endings are ignored, so a CRLF checkout does not count as stale.
  if (existing?.replace(/\r\n/g, '\n') === content) return false;
  if (!check) {
    if (existing !== null && !/^\/\/ @generated – do not edit\r?\n/.test(existing)) {
      throw new Error(
        `Refusing to overwrite ${file}: missing generated header. Move handwritten content to another file before running opti-codegen.`,
      );
    }    
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      await fs.writeFile(tmp, content);
      await fs.rename(tmp, file);
    } catch (error) {
      await fs.rm(tmp, { force: true });
      throw error;
    }
  }
  return true;
}

/**
 * Main generator function. Throws when `optimizely.config.mjs` is missing.
 * Scans components, generates registry.ts and global.d.ts files.
 * Optimized: reads all files once, parses once, generates both outputs.
 */
export async function generate(root = process.cwd(), { check = false } = {}) {
  const config = await loadConfig(root);
  if (!config) {
    throw new Error(`optimizely.config.mjs not found in ${root}. Nothing was generated.`);
  }
  const warnings: string[] = [];
  const files = await scanComponents(root, config, warnings);

  const registryFile = path.join(await registryDir(root), 'registry.ts');

  // Parse all files once in parallel
  const data = await parseAllFiles(files, registryFile, root, warnings);

  // Extract property group keys from config
  const propertyGroupKeys = new Set<string>(
    (config?.propertyGroups || [])
      .map((pg: any) => pg.key)
      .filter((k: unknown): k is string => typeof k === 'string'),
  );

  if (data.components.length > 0 && data.missingComponents.length > 0) {
    warnings.push(
      `No component found for content type(s): ${data.missingComponents.join(', ')}`,
    );
  }

  // Generate both file contents
  const registryContent = buildRegistryContent(data);
  const typesContent = buildTypesContent(
    data.contentTypeKeys,
    propertyGroupKeys,
    data.mayContainKeys,
  );

  const typesFile = path.join(root, 'global.d.ts');
  // allSettled: both writes finish before an error is thrown, so a watch-mode rerun never overlaps one still running.
  const results = await Promise.allSettled([
    writeIfChanged(registryFile, registryContent, check),
    writeIfChanged(typesFile, typesContent, check),
  ]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
  const changed = results.map(r => (r as PromiseFulfilledResult<boolean>).value);

  /** With `check`, the generated files that are missing or out of date. */
  const stale = [registryFile, typesFile].filter((_, i) => changed[i]);
  return { files, registryFile, stale, warnings };
}
