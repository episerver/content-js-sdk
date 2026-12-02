import { Args, Flags } from '@oclif/core';
import * as path from 'node:path';
import { writeFile, access, mkdir, mkdtemp } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import chalk from 'chalk';
import ora from 'ora';
import { BaseCommand } from '../../baseCommand.js';
import { findComponentFiles } from '../../service/utils.js';
import { isContentType } from '@optimizely/cms-sdk';
import type { ContentTypes } from '@optimizely/cms-sdk';

type AnyContentType = ContentTypes.AnyContentType;

type ContentTypeSource = {
  file: string;
  exportName: string;
  contentType: AnyContentType;
};

type ImportedSource = ContentTypeSource & { localName: string };

type ClientEntry = { clientKey: string; localName: string; label: string };

// ---------------------------------------------------------------------------
// Config reading
// ---------------------------------------------------------------------------

async function readConfig(configPath: string) {
  const config = await import(configPath);
  return {
    componentPaths: config.default['components'] as string[],
  };
}

async function scanContentTypes(
  componentPaths: string[],
  cwdUrl: string,
): Promise<ContentTypeSource[]> {
  const esbuild = await import('esbuild');
  const cwdPath = fileURLToPath(cwdUrl);
  const files = await findComponentFiles(componentPaths, cwdUrl);
  const tmpDir = await mkdtemp(path.join(tmpdir(), 'optimizely-cli-'));
  const results: ContentTypeSource[] = [];

  for (const file of files) {
    const outPath = path.join(tmpDir, `${file.replace(/[/\\]/g, '_')}.js`);

    try {
      await esbuild.build({
        entryPoints: [file],
        absWorkingDir: cwdPath,
        bundle: true,
        platform: 'node',
        outfile: outPath,
        jsx: 'transform',
        loader: { '.tsx': 'tsx', '.jsx': 'jsx' },
      });
    } catch {
      continue;
    }

    let loaded: Record<string, unknown>;
    try {
      loaded = await import(pathToFileURL(outPath).href);
    } catch {
      continue;
    }

    for (const [exportName, value] of Object.entries(loaded)) {
      if (isContentType(value)) {
        results.push({
          file,
          exportName,
          contentType: value as AnyContentType,
        });
      }
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Code generation helpers
// ---------------------------------------------------------------------------

function toClientKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/(^_|_$)/g, '')
    .toLowerCase();
}

// Barrel files re-export the same definition, so the first file in `components` order wins (as in push).
function uniqueByKey(sources: ContentTypeSource[]): ContentTypeSource[] {
  return sources.filter(
    (source, index) =>
      sources.findIndex(it => it.contentType.key === source.contentType.key) === index,
  );
}

function toLocalName(source: ContentTypeSource): string {
  if (source.exportName !== 'default') return source.exportName;

  return `${source.contentType.key.replace(/[^A-Za-z0-9_$]/g, '_')}ContentType`;
}

const describeSource = (source: ContentTypeSource) =>
  `${source.contentType.key} (${source.file})`;

function findDuplicates<T>(
  items: T[],
  keyOf: (item: T) => string,
  describe: (item: T) => string,
): string[] {
  return [...new Set(items.map(keyOf))]
    .map(key => items.filter(it => keyOf(it) === key))
    .filter(group => group.length > 1)
    .map(group => `"${keyOf(group[0])}" is used by ${group.map(describe).join(' and ')}`);
}

function assertNoConflicts(conflicts: string[], subject: string, fix: string): void {
  if (conflicts.length === 0) return;

  throw new Error(
    [
      `Cannot generate the client because of conflicting ${subject}:`,
      ...conflicts.map(it => `  - ${it}`),
      fix,
    ].join('\n'),
  );
}

function withLocalNames(
  sources: ContentTypeSource[],
  reservedNames: string[],
): ImportedSource[] {
  const imported = sources.map(source => ({ ...source, localName: toLocalName(source) }));
  const reserved = imported
    .filter(it => reservedNames.includes(it.localName))
    .map(it => `"${it.localName}" is reserved, used by ${describeSource(it)}`);
  const clashes = findDuplicates(imported, it => it.localName, describeSource);

  assertNoConflicts(
    [...reserved, ...clashes],
    'export names',
    'Rename the exports so that each content type has a unique name.',
  );

  return imported;
}

function toClientEntries(
  builtIns: typeof BUILT_IN_ENTRIES,
  imported: ImportedSource[],
): ClientEntry[] {
  const entries = [
    ...builtIns.map(it => ({
      clientKey: toClientKey(it.key),
      localName: it.exportName,
      label: `${it.key} (built-in)`,
    })),
    ...imported.map(it => ({
      clientKey: toClientKey(it.contentType.key),
      localName: it.localName,
      label: describeSource(it),
    })),
  ];

  assertNoConflicts(
    findDuplicates(entries, it => it.clientKey, it => it.label),
    'client keys',
    'Rename one of the content type keys.',
  );

  return entries;
}

function toImportSpecifier(source: ImportedSource): string {
  return source.exportName === source.localName
    ? source.exportName
    : `${source.exportName} as ${source.localName}`;
}

function buildImports(
  sources: ImportedSource[],
  outputDir: string,
  configDir: string,
): string[] {
  const files = [...new Set(sources.map(it => it.file))];

  return files.map(file => {
    const absFile = path.resolve(configDir, file);
    const relative = path
      .relative(outputDir, absFile)
      .replace(/\\/g, '/')
      .replace(/\.(tsx?|jsx?)$/, '');
    const specifier = relative.startsWith('.') ? relative : `./${relative}`;
    const names = sources
      .filter(it => it.file === file)
      .map(toImportSpecifier)
      .join(', ');

    return `import { ${names} } from '${specifier}';`;
  });
}

const BUILT_IN_ENTRIES = [
  { exportName: 'BlankExperienceContentType', key: 'BlankExperience', baseType: '_experience' },
  { exportName: 'BlankSectionContentType', key: 'BlankSection', baseType: '_section' },
];

const SDK_NAMES = ['getClient', 'createTypedClient'];
const RESERVED_NAMES = [...SDK_NAMES, 'getTypedClient'];

const baseTypeOf = (contentType: AnyContentType) =>
  'baseType' in contentType ? contentType.baseType : undefined;

/** Builds the source of the generated typed client file. */
export function generateClientFile(
  sources: ContentTypeSource[],
  outputDir: string,
  configDir: string,
  filter?: string,
): string {
  const matchesFilter = (baseType?: string) => !filter || baseType === filter;
  const userSources = uniqueByKey(
    sources.filter(it => matchesFilter(baseTypeOf(it.contentType))),
  );

  if (userSources.length === 0)
    throw new Error(
      filter
        ? `No content types found with baseType '${filter}'`
        : 'No content types found in the configured component paths',
    );

  // A user definition with a built-in's key replaces the built-in.
  const userKeys = userSources.map(it => it.contentType.key);
  const builtIns = BUILT_IN_ENTRIES.filter(
    it => matchesFilter(it.baseType) && !userKeys.includes(it.key),
  );
  const builtInNames = builtIns.map(it => it.exportName);

  const imported = withLocalNames(userSources, [...RESERVED_NAMES, ...builtInNames]);
  const entries = toClientEntries(builtIns, imported);
  const sdkImport = [...SDK_NAMES, ...builtInNames].join(', ');

  return [
    `/**`,
    ` * Auto-generated typed client. Do not edit manually.`,
    ` * Re-generate with: optimizely-cms-cli generate client`,
    ` */`,
    `import { ${sdkImport} } from '@optimizely/cms-sdk';`,
    ...buildImports(imported, outputDir, configDir),
    ``,
    `export function getTypedClient() {`,
    `  return createTypedClient(getClient(), {`,
    ...entries.map(it => `  ${it.clientKey}: ${it.localName},`),
    `  });`,
    `}`,
    ``,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

export default class GenerateClient extends BaseCommand<typeof GenerateClient> {
  static override args = {
    config: Args.string({
      description: 'path to the Optimizely configuration file',
      default: './optimizely.config.mjs',
    }),
  };

  static override flags = {
    output: Flags.string({
      char: 'o',
      description: 'output file path for the generated client',
      default: './lib/client.ts',
    }),
    filter: Flags.string({
      char: 'f',
      description: 'only include content types with this baseType (e.g. _page, _experience)',
    }),
  };

  static override description =
    'Generate a typed GraphQL client from discovered content types';

  static override examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --output ./src/generated/client.ts',
    '<%= config.bin %> <%= command.id %> --filter _page',
    '<%= config.bin %> <%= command.id %> ./custom-config.mjs -o ./lib/client.ts',
  ];

  public async run(): Promise<void> {
    const { args, flags } = await this.parse(GenerateClient);
    const configFilePath = path.resolve(process.cwd(), args.config);
    const outputPath = path.resolve(process.cwd(), flags.output);

    try {
      await access(configFilePath, constants.R_OK);
    } catch {
      console.error(chalk.red(`Configuration file not found: ${configFilePath}`));
      process.exit(1);
    }

    const configUrl = pathToFileURL(configFilePath).href;
    const { componentPaths } = await readConfig(configUrl);

    if (!componentPaths || !Array.isArray(componentPaths)) {
      console.error(
        chalk.red('Invalid configuration: "components" field must be an array'),
      );
      process.exit(1);
    }

    const spinner = ora('Scanning content types...').start();
    const configDir = path.dirname(configFilePath);
    const configDirUrl = pathToFileURL(configDir).href;

    const sources = uniqueByKey(await scanContentTypes(componentPaths, configDirUrl));
    spinner.succeed(
      `Found ${sources.length} content type${sources.length === 1 ? '' : 's'}`,
    );

    const outputDir = path.dirname(outputPath);
    let content: string;
    try {
      content = generateClientFile(sources, outputDir, configDir, flags.filter);
    } catch (error) {
      console.error(chalk.red((error as Error).message));
      process.exit(1);
    }

    await mkdir(outputDir, { recursive: true });
    await writeFile(outputPath, content, 'utf-8');

    console.log(chalk.green(`✔ Generated typed client at ${chalk.bold(flags.output)}`));

    const filtered = flags.filter
      ? sources.filter(
          s => 'baseType' in s.contentType && s.contentType.baseType === flags.filter,
        )
      : sources;

    for (const source of filtered) {
      const clientKey = toClientKey(source.contentType.key);
      console.log(
        chalk.dim(`  ${clientKey} → ${source.contentType.key} (${source.file})`),
      );
    }
  }
}
