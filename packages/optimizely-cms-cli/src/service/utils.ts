import { glob } from 'glob';
import * as esbuild from 'esbuild';
import { tmpdir } from 'node:os';
import { mkdtemp } from 'node:fs/promises';

import type {
  ContentTypes,
  DisplayTemplates,
  PropertyGroupType,
} from '@optimizely/cms-sdk';
import { isContentType, isDisplayTemplate, isContract } from '@optimizely/cms-sdk';
import chalk from 'chalk';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type {
  ApplicationHostType,
  ApplicationsType,
  BuildConfig,
} from '@optimizely/cms-sdk/buildConfig';
import { validateRequiredStringField } from '../util/validate.js';
import { OptimizelyCliError } from './error.js';

// TYPES

export type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

export type AnyContentType = ContentTypes.AnyContentType;

export type DisplayTemplate = DisplayTemplates.DisplayTemplate;

type PermittedTypes = ContentTypes.PermittedTypes;

export type AllowedOrRestrictedType = {
  type: string;
  items: {
    allowedTypes?: PermittedTypes[];
    restrictedTypes?: PermittedTypes[];
  };
  allowedTypes?: PermittedTypes[];
  restrictedTypes?: PermittedTypes[];
};

export type FoundContentType = {
  path: string;
  contentType: AnyContentType;
  displayTemplates: DisplayTemplate;
};

export type ContentTypeMeta = Pick<FoundContentType, 'contentType' | 'path'>;
export type DisplayTemplateMeta = Pick<FoundContentType, 'displayTemplates' | 'path'>;

/** Settings read from the config file; unvalidated, since the file is user JavaScript */
export type ConfigSettings = {
  componentPaths?: BuildConfig['components'];
  propertyGroups?: BuildConfig['propertyGroups'];
  applications?: BuildConfig['applications'];
  content?: BuildConfig['content'];
  locale?: BuildConfig['locale'];
};

type FileMetaData = {
  contentTypes: AnyContentType[];
  displayTemplates: DisplayTemplate[];
  contracts: ContentTypes.Contract[];
};

type RawPropertyGroup = { key?: unknown; displayName?: unknown; sortOrder?: unknown };

// UTILITY FUNCTIONS

const unique = <T>(array: T[]): T[] => [...new Set(array)];

// METADATA EXTRACTION

const cleanType = <T extends object>(obj: T): T => {
  const { __type, tag, ...cleaned } = obj as Record<string, unknown>;

  return cleaned as T;
};

/**
 * Extracts and categorizes metadata (content types, display templates, contracts) from an imported module.
 */
export const extractMetaData = (
  obj: unknown,
): {
  contentTypeData: AnyContentType[];
  displayTemplateData: DisplayTemplate[];
  contractData: ContentTypes.Contract[];
} => {
  if (typeof obj !== 'object' || obj === null) {
    return {
      contentTypeData: [],
      displayTemplateData: [],
      contractData: [],
    };
  }

  const values = Object.values(obj);

  const contentTypeData = values.filter(isContentType).map(cleanType);
  const displayTemplateData = values.filter(isDisplayTemplate).map(cleanType);
  const contractData = values.filter(isContract).map(cleanType);

  return {
    contentTypeData,
    displayTemplateData,
    contractData,
  };
};

/**
 * Resolves a PermittedTypes value to a key name string, handling '_self' references.
 */
export const extractKeyName = (input: PermittedTypes, parentKey: string): string =>
  typeof input === 'string' ?
    input === '_self' ?
      parentKey
    : input.trim()
  : input.key;

// FILE COMPILATION AND DISCOVERY

/**
 * Bundles a component file with esbuild into `outDir` and imports the result.
 */
export const compileAndImport = async (
  inputName: string,
  cwdUrl: string,
  outDir: string,
): Promise<Record<string, unknown>> => {
  const cwdPath = fileURLToPath(cwdUrl);
  const outPath = path.join(outDir, `${inputName}.js`);

  await esbuild.build({
    entryPoints: [inputName],
    absWorkingDir: cwdPath,
    bundle: true,
    platform: 'node',
    outfile: outPath,
  });

  try {
    return await import(pathToFileURL(outPath).href);
  } catch (error) {
    throw new OptimizelyCliError(
      `Error when importing the file at path "${outPath}": ${(error as Error).message}`,
    );
  }
};

/**
 * Splits `components` config entries into glob include patterns and exclude patterns.
 * Entries starting with `!` (e.g. `!src/legacy`) are treated as exclusions and are
 * fed to `glob`'s `ignore` option instead of being globbed themselves.
 */
const separatePatterns = (paths: string[]): { include: string[]; exclude: string[] } => {
  // keep everything that is NOT an exclusion (`!`-prefixed) as an include pattern
  const include = paths.filter(path => !path.startsWith('!'));

  const exclude = paths
    // pick out only the exclusion entries
    .filter(path => path.startsWith('!'))
    // drop the leading '!' so it becomes a plain glob pattern
    .map(path => path.substring(1))
    // expand each pattern to also match files nested under it, so a bare
    // directory exclude like `!src/legacy` also excludes `src/legacy/Old.ts`
    .flatMap(path => [path, `${path}/**`]);

  return { include, exclude };
};

const validatePatterns = (includePatterns: string[], excludePatterns: string[]): void => {
  if (includePatterns.length === 0 && excludePatterns.length > 0) {
    throw new OptimizelyCliError(
      `❌ [optimizely-cms-cli] Invalid component paths: cannot have only exclusion patterns`,
    );
  }
};

const findFilesFromPatterns = async (
  includePatterns: string[],
  excludePatterns: string[],
  cwd: string,
): Promise<string[]> => {
  const allFilesWithDuplicates = (
    await Promise.all(
      includePatterns.map(pattern =>
        glob(pattern, {
          cwd,
          dotRelative: true,
          posix: true,
          ignore: excludePatterns,
        }),
      ),
    )
  ).flat();

  // preserve `components` pattern order so earlier entries take precedence on key conflicts
  return unique(allFilesWithDuplicates);
};

const printFileContent = (
  type: string,
  filePath: string,
  metaData: AnyContentType | DisplayTemplate | PropertyGroupType,
): void => {
  console.log(
    `${type} ${chalk.bold(metaData.key)} found in ${chalk.yellow.italic.underline(filePath)}`,
  );
};

const processFile = async (
  file: string,
  { cwd, tmpDir, shouldLog }: { cwd: string; tmpDir: string; shouldLog: boolean },
): Promise<FileMetaData> => {
  const loaded = await compileAndImport(file, cwd, tmpDir);
  const { contentTypeData, displayTemplateData, contractData } = extractMetaData(loaded);
  const found = [
    ...contentTypeData.map(it => ['Content Type', it] as const),
    ...displayTemplateData.map(it => ['Display Template', it] as const),
    ...contractData.map(it => ['Contract', it] as const),
  ];

  if (shouldLog) {
    for (const [type, metaData] of found) printFileContent(type, file, metaData);
  }

  return {
    contentTypes: contentTypeData,
    displayTemplates: displayTemplateData,
    contracts: contractData,
  };
};

/**
 * Resolves the `components` config patterns (including `!` exclusions) to a list of files.
 */
export const findComponentFiles = async (
  componentPaths: string[],
  cwd: string,
): Promise<string[]> => {
  const cleanedPaths = componentPaths.map(p => p.trim()).filter(p => p.length > 0);
  const { include: includePatterns, exclude: excludePatterns } =
    separatePatterns(cleanedPaths);

  validatePatterns(includePatterns, excludePatterns);

  return findFilesFromPatterns(includePatterns, excludePatterns, cwd);
};

/**
 * Discovers and compiles component files from glob patterns, extracting all metadata.
 */
export const findMetaData = async (
  componentPaths: string[],
  cwd: string,
  { log: shouldLog = true } = {},
): Promise<FileMetaData> => {
  const allFiles = await findComponentFiles(componentPaths, cwd);
  const tmpDir = await mkdtemp(path.join(tmpdir(), 'optimizely-cli-'));
  const results = await Promise.all(
    allFiles.map(file => processFile(file, { cwd, tmpDir, shouldLog })),
  );

  return {
    contentTypes: results.flatMap(it => it.contentTypes),
    displayTemplates: results.flatMap(it => it.displayTemplates),
    contracts: results.flatMap(it => it.contracts),
  };
};

/** Reads and parses the Optimizely CMS configuration file. */
export const readFromPath = async (configPath: string): Promise<ConfigSettings> => {
  try {
    const { default: config } = await import(configPath);

    return {
      componentPaths: config.components,
      propertyGroups: config.propertyGroups,
      applications: config.applications,
      content: config.content,
      locale: config.locale,
    };
  } catch (error) {
    console.error(chalk.red('Failed to read configuration file'));
    if (error instanceof Error) console.error(chalk.dim(error.message));
    throw error;
  }
};

// PROPERTY GROUPS

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

function normalizePropertyGroup(
  group: RawPropertyGroup,
  index: number,
): PropertyGroupType {
  const { key, displayName, sortOrder } = group;

  if (!isNonEmptyString(key)) {
    throw new OptimizelyCliError(
      `Error in property groups: Property group at index ${index} has an empty or missing "key" field`,
    );
  }

  return {
    key,
    displayName:
      isNonEmptyString(displayName) ? displayName : (
        key.charAt(0).toUpperCase() + key.slice(1)
      ),
    sortOrder: typeof sortOrder === 'number' ? sortOrder : index + 1,
  };
}

function deduplicatePropertyGroups(groups: PropertyGroupType[]): PropertyGroupType[] {
  const keys = groups.map(it => it.key);
  const isFirstOccurrence = (key: string, index: number) => keys.indexOf(key) === index;
  const duplicates = unique(keys.filter((key, index) => !isFirstOccurrence(key, index)));

  if (duplicates.length > 0) {
    console.warn(
      chalk.yellow(
        `Warning: Duplicate property group keys found: ${duplicates.join(', ')}. Keeping the first occurrence of each.`,
      ),
    );
  }

  return groups.filter((group, index) => isFirstOccurrence(group.key, index));
}

/**
 * Logs a labelled list, e.g. `Property Groups found: [SEO, Meta]`. Skips empty lists.
 */
export const logList = (label: string, items: string[]): void => {
  if (items.length > 0) {
    console.log(`${label}: ${chalk.bold.cyan(`[${items.join(', ')}]`)}`);
  }
};

/**
 * Validates and normalizes property groups, auto-generating missing fields and removing duplicates.
 */
export const normalizePropertyGroups = (propertyGroups: unknown): PropertyGroupType[] => {
  if (!Array.isArray(propertyGroups)) {
    throw new OptimizelyCliError('propertyGroups must be an array');
  }

  return deduplicatePropertyGroups(
    propertyGroups.map((group: RawPropertyGroup, index) =>
      normalizePropertyGroup(group, index),
    ),
  );
};

// VALIDATORS

const REQUIRED_APPLICATION_FIELDS: Array<
  keyof Pick<ApplicationsType, 'key' | 'displayName' | 'type'>
> = ['key', 'displayName', 'type'];

const REQUIRED_HOST_FIELDS: Array<keyof Pick<ApplicationHostType, 'authority'>> = [
  'authority',
];

function validateApplication(app: ApplicationsType, index: number): void {
  for (const fieldName of REQUIRED_APPLICATION_FIELDS) {
    validateRequiredStringField(app[fieldName], {
      fieldName,
      context: 'applications',
      index,
    });
  }

  for (const [hostIndex, host] of (app.hosts ?? []).entries()) {
    for (const fieldName of REQUIRED_HOST_FIELDS) {
      const location = { fieldName, context: 'hosts', index: hostIndex };

      validateRequiredStringField(host[fieldName], location);
    }
  }
}

/**
 * Validates application configuration, ensuring required fields are present and properly formatted.
 */
export const validateApplications = (
  applications: ApplicationsType[],
  content?: unknown[],
): ApplicationsType[] => {
  if (!Array.isArray(applications)) {
    throw new OptimizelyCliError(
      'Validation error: "applications" must be an array in the config file',
    );
  }

  for (const [index, app] of applications.entries()) validateApplication(app, index);

  // an application without entryPoint gets it from the content config
  if (applications.some(app => !app.entryPoint) && !content)
    throw new Error(
      'Content configuration required when applications defined without entryPoint. Either configure entryPoint in application OR configure content array',
    );

  return applications;
};
