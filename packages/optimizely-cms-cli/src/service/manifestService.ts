import * as path from 'node:path';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { pathToFileURL } from 'node:url';
import chalk from 'chalk';
import ora from 'ora';
import type { DisplayTemplates, PropertyGroupType } from '@optimizely/cms-sdk';
import type {
  ApplicationsType,
  ContentType as ContentConfig,
} from '@optimizely/cms-sdk/buildConfig';
import type { components, paths } from './apiSchema/openapi-schema-types.js';
import { API_VERSION, type RestApiClient } from './cmsRestClient.js';
import { OptimizelyCliError } from './error.js';
import { findMetaData, logList, readFromPath, normalizePropertyGroups } from './utils.js';
import { mapContentToManifest } from '../mapper/contentToPackage.js';
import { pluralize } from '../util/general.js';
import type { ManifestContentType } from '../util/manifest.js';
import { contractToManifest, validateContentAreaConstraints } from '../util/mapping.js';
import {
  expandComponentPreviewUrlFormats,
  previewableContentTypeKeys,
  validateApplications,
} from '../util/validate.js';
import { SECTIONS } from '../util/normalizeManifest.js';

type ImportResult =
  paths['/manifest']['post']['responses']['200']['content']['application/json'];
type ServerManifest =
  paths['/manifest']['get']['responses']['200']['content']['application/json'];
type ProblemDetails = components['schemas']['ProblemDetails'];

/** A configuration file mapped to a manifest, plus the global settings synced outside it */
type BuiltManifest = {
  manifest: {
    contentTypes: ManifestContentType[];
    displayTemplates: DisplayTemplates.DisplayTemplate[];
    propertyGroups: PropertyGroupType[];
  };
  applications: ApplicationsType[];
  content: ContentConfig[];
  locale: string[];
};

const MANIFEST_MEDIA_TYPE = `application/vnd.optimizely.cms.${API_VERSION}.manifest+json`;

// explicit types are required for a bare call to narrow the caller's types
const exitWithMessage: (message: string) => never = message => {
  console.error(chalk.red(message));
  process.exit(1);
};

const exitWithProblem: (problem: ProblemDetails) => never = problem => {
  console.error(
    chalk.red(
      `Error ${problem.status}: ${problem.title ?? 'Unknown error'} (${problem.code ?? 'N/A'})`,
    ),
  );
  if (problem.detail) console.error(chalk.dim(problem.detail));

  for (const [index, error] of (problem.errors ?? []).entries()) {
    console.error(`  - ERROR ${index + 1}`);
    console.error(chalk.dim(`      [DETAIL] ${error.detail}`));
    console.error(chalk.dim(`      [FIELD]  ${error.field}\n`));
  }

  process.exit(1);
};

const displayNamesOf = (items: Array<{ displayName: string }>) =>
  items.map(it => it.displayName);

const exitIfConfigMissing = async (configFilePath: string) => {
  try {
    await access(configFilePath, constants.R_OK);
  } catch {
    console.error(chalk.red(`Configuration file not found: ${configFilePath}`));
    console.error(chalk.dim(`Make sure the file exists and is readable.`));
    process.exit(1);
  }
};

const exitOnConstraintErrors = (errors: string[]) => {
  if (errors.length === 0) return;

  console.error(
    chalk.red(
      `\nInvalid content type configuration (${errors.length} ${pluralize(errors.length, 'issue')} found):`,
    ),
  );
  for (const error of errors) console.error(chalk.red(`  ✖ ${error}`));
  console.error(
    chalk.dim(
      '\n  Resolve the issues above and run the command again. Nothing was pushed to the CMS.\n',
    ),
  );
  process.exit(1);
};

/**
 * Loads and validates a configuration file and maps it to the manifest shape,
 * returning the manifest plus the global settings synced outside it.
 */
export const buildManifest = async (
  configFilePath: string,
  { log = true } = {},
): Promise<BuiltManifest> => {
  await exitIfConfigMissing(configFilePath);

  const { componentPaths, propertyGroups, applications, content, locale } =
    await readFromPath(pathToFileURL(configFilePath).href);

  if (!Array.isArray(componentPaths)) {
    exitWithMessage('Invalid configuration: "components" field must be an array');
  }

  // the component globs are relative to the config file
  const configDirectory = pathToFileURL(path.dirname(configFilePath)).href;
  const { contentTypes, displayTemplates, contracts } = await findMetaData(
    componentPaths,
    configDirectory,
    { log },
  );

  exitOnConstraintErrors(validateContentAreaConstraints(contentTypes).errors);

  const normalizedPropertyGroups =
    propertyGroups ? normalizePropertyGroups(propertyGroups) : [];

  const validatedApplications =
    applications ?
      expandComponentPreviewUrlFormats(
        validateApplications(
          applications,
          content,
          previewableContentTypeKeys(contentTypes),
        ),
        contentTypes,
      )
    : [];

  if (log) {
    logList('Property Groups found', displayNamesOf(normalizedPropertyGroups));
    logList('Applications found', displayNamesOf(validatedApplications));
  }

  return {
    manifest: {
      contentTypes: mapContentToManifest(contentTypes).concat(
        contracts.map(contractToManifest),
      ),
      displayTemplates,
      propertyGroups: normalizedPropertyGroups,
    },
    applications: validatedApplications,
    content: (Array.isArray(content) ? content : []) as ContentConfig[],
    locale: (Array.isArray(locale) ? locale : []) as string[],
  };
};

/** Uploads a manifest and returns the import result; exits when the request fails. */
export const uploadManifest = async (
  restClient: RestApiClient,
  manifest: unknown,
  force = false,
): Promise<ImportResult> => {
  const spinner = ora('Uploading configuration file').start();

  const response = await restClient.POST('/manifest', {
    headers: {
      accept: 'application/json',
      'content-type': MANIFEST_MEDIA_TYPE,
    },
    // The SDK's property types are wider than the API schema (e.g. binary); the CMS validates the manifest
    body: manifest as components['schemas']['Manifest'],
    params: {
      header: {
        'cms-ignore-data-loss-warnings': force,
      },
    },
  });

  if (response.error) {
    spinner.fail(chalk.red(' Error'));
    exitWithProblem(response.error);
  }

  spinner.succeed(chalk.green('Configuration file uploaded'));

  if (!response.data) exitWithMessage('The server did not respond with any content');

  return response.data;
};

const fetchErrorMessage = (
  error?: ProblemDetails & { message?: string },
  response?: Response,
) => {
  const status = error?.status ?? response?.status;
  const title = error?.title ?? error?.message ?? response?.statusText;
  const detail = error?.detail;

  return [
    'Failed to fetch manifest from CMS',
    status ? chalk.dim(` (status ${status})`) : '',
    title ? `: ${chalk.yellow(title)}` : '',
    detail ? chalk.dim(` - ${detail}`) : '',
  ].join('');
};

/** Fetches the content types, display templates and property groups stored in the CMS. */
export const fetchManifest = async (
  restClient: RestApiClient,
  { includeReadOnly = false } = {},
): Promise<ServerManifest> => {
  const { data, error, response } = await restClient.GET('/manifest', {
    params: {
      query: {
        sections: SECTIONS,
        ...(includeReadOnly ? { includeReadOnly } : {}),
      },
    },
  });

  if (error || !response.ok) {
    throw new OptimizelyCliError(fetchErrorMessage(error, response));
  }

  return data;
};
