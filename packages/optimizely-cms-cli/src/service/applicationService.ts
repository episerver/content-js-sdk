import type { components } from './apiSchema/openapi-schema-types.js';
import type {
  ApplicationsType,
  ContentType as ContentConfig,
} from '@optimizely/cms-sdk/buildConfig';
import { createApiClient } from './cmsRestClient.js';
import { OptimizelyCliError } from './error.js';
import { HTTP_STATUS } from '../util/general.js';
import ora from 'ora';
import chalk from 'chalk';

type Application = components['schemas']['Application'];
/**
 * `componentPreviewUrlFormats` is not in the generated API schema yet, so it is
 * added here. Drop this once the schema is regenerated with the field.
 */
type ApplicationPatch = components['schemas']['ApplicationPatch'] & {
  componentPreviewUrlFormats?: { [key: string]: string } | null;
};
type ProblemDetails = components['schemas']['ProblemDetails'];
type FieldError = NonNullable<ProblemDetails['errors']>[number];

// The generated schema types the API's string enums (type, preferredUrlScheme) as empty records
type Host = {
  authority: string;
  type?: unknown;
  locale?: string;
  preferredUrlScheme?: unknown;
};

// UTILITIES

const formatFieldError = ({ field, detail }: FieldError) =>
  `  ${field ? `[${field}]` : ''} ${detail}`;

function formatApiError(error: ProblemDetails | undefined, operation: string): Error {
  const errorTitle = error?.title ?? 'Unknown error';

  if (Array.isArray(error?.errors)) {
    const formattedErrors = error.errors.map(formatFieldError).join('\n');

    return new OptimizelyCliError(
      `Failed to ${operation}: ${errorTitle}\n${formattedErrors}`,
    );
  }

  const errorDetails = error?.detail ?? JSON.stringify(error);

  return new OptimizelyCliError(
    `Failed to ${operation}: ${errorTitle}. Details: ${errorDetails}`,
  );
}

const normalizeType = (type: unknown, defaultType = 'website'): string =>
  typeof type === 'string' ? type : defaultType;

const isContentRef = (value: string | undefined) =>
  value && (value.startsWith('cms://') || value.startsWith('content://'));

function keyOf(app: ApplicationsType): string {
  if (!app.key) throw new OptimizelyCliError('Application key is required');

  return app.key;
}

// COMPARISON HELPERS

/** Compares two host arrays for equality. */
export const areHostsEqual = (
  hosts1: Host[] | undefined,
  hosts2: Host[] | undefined,
): boolean => {
  if (!hosts1 && !hosts2) return true;
  if (!hosts1 || !hosts2) return false;
  if (hosts1.length !== hosts2.length) return false;

  return hosts1.every((host1, index) => {
    const host2 = hosts2[index];
    return (
      host1.authority === host2.authority &&
      normalizeType(host1.type) === normalizeType(host2.type) &&
      host1.locale === host2.locale &&
      host1.preferredUrlScheme === host2.preferredUrlScheme
    );
  });
};

/** Compares two previewUrlFormats objects for equality. */
export const arePreviewUrlFormatsEqual = (
  formats1: Record<string, string> | undefined,
  formats2: Record<string, string> | undefined,
): boolean => {
  if (!formats1 && !formats2) return true;
  if (!formats1 || !formats2) return false;

  const keys1 = Object.keys(formats1).sort();
  const keys2 = Object.keys(formats2).sort();

  if (keys1.length !== keys2.length || !keys1.every((key, i) => key === keys2[i])) {
    return false;
  }

  return keys1.every(key => formats1[key] === formats2[key]);
};

/**
 * Detects changes between existing application and config.
 * Returns a patch object with only changed fields, or null if no changes.
 */
export const detectApplicationChanges = (
  existingApp: Application,
  configApp: ApplicationsType,
): ApplicationPatch | null => {
  const patch: ApplicationPatch = {};
  const isWebsiteType = configApp.type === 'website';

  if (configApp.displayName !== existingApp.displayName) {
    patch.displayName = configApp.displayName;
  }

  if (configApp.type !== normalizeType(existingApp.type)) {
    patch.type = configApp.type as unknown as ApplicationPatch['type'];
  }

  if (
    isContentRef(configApp.entryPoint) &&
    configApp.entryPoint !== existingApp.entryPoint
  ) {
    patch.entryPoint = configApp.entryPoint;
  }

  if (configApp.isDefault !== existingApp.isDefault) {
    patch.isDefault = configApp.isDefault;
  }

  if (
    configApp.useApplicationSpecificAssets !== existingApp.useApplicationSpecificAssets
  ) {
    patch.useApplicationSpecificAssets = configApp.useApplicationSpecificAssets;
  }

  if (!areHostsEqual(existingApp.hosts, configApp.hosts)) {
    patch.hosts = configApp.hosts as unknown as ApplicationPatch['hosts'];
  }

  if (isWebsiteType) {
    if (configApp.usePreviewTokens !== existingApp.usePreviewTokens) {
      patch.usePreviewTokens = configApp.usePreviewTokens;
    }

    if (
      !arePreviewUrlFormatsEqual(
        existingApp.previewUrlFormats,
        configApp.previewUrlFormats,
      )
    ) {
      patch.previewUrlFormats = configApp.previewUrlFormats;
    }

    if (
      !arePreviewUrlFormatsEqual(
        (existingApp as ApplicationPatch).componentPreviewUrlFormats ?? undefined,
        configApp.componentPreviewUrlFormats,
      )
    ) {
      patch.componentPreviewUrlFormats = configApp.componentPreviewUrlFormats;
    }
  }

  // a field left out of the config can't be sent in a merge patch, so it isn't a change
  const changes = Object.entries(patch).filter(([, value]) => value !== undefined);

  return changes.length ? (Object.fromEntries(changes) as ApplicationPatch) : null;
};

// VALIDATION HELPERS

const validateEntryPoint = (app: ApplicationsType): void => {
  if (!app.entryPoint) {
    throw new OptimizelyCliError(`No entryPoint defined for application ${app.key}`);
  }
};

const validateInProcessWebsiteFields = (app: ApplicationsType): void => {
  if (
    app.type === 'inProcessWebsite' &&
    ('usePreviewTokens' in app ||
      'previewUrlFormats' in app ||
      'componentPreviewUrlFormats' in app)
  ) {
    throw new OptimizelyCliError(
      `Invalid fields for inProcessWebsite application ${app.key}`,
    );
  }
};

const withDefaultPreviewFormats = (app: ApplicationsType): ApplicationsType =>
  app.type !== 'inProcessWebsite' && !app.previewUrlFormats ?
    {
      ...app,
      previewUrlFormats: {
        any: '{host}/preview?key={key}&ver={version}&loc={locale}&ctx={context}',
      },
    }
  : app;

// API OPERATIONS

const createApplication = async (
  application: Application,
  host?: string,
): Promise<Application | undefined> => {
  const client = await createApiClient(host);

  const response = await client.POST('/applications', {
    body: application,
    params: {
      header: {
        Prefer: ['return=representation'],
      },
    },
  });

  if (!response.response.ok) {
    throw formatApiError(response.error, 'create application');
  }

  return response.data;
};

const updateApplication = async (
  key: string,
  patch: ApplicationPatch,
  host?: string,
): Promise<void> => {
  const client = await createApiClient(host);

  const response = await client.PATCH('/applications/{key}', {
    params: {
      path: { key },
    },
    body: patch,
    bodySerializer: body => JSON.stringify(body),
    headers: {
      'Content-Type': 'application/merge-patch+json',
    },
  });

  if (!response.response.ok) {
    throw formatApiError(response.error, 'update application');
  }
};

// APPLICATION

const getApplication = async (
  key: string,
  host?: string,
): Promise<Application | undefined> => {
  const client = await createApiClient(host);

  const response = await client.GET('/applications/{key}', {
    params: {
      path: { key },
    },
  });

  if (response.response.status === HTTP_STATUS.NOT_FOUND) return undefined;

  if (!response.response.ok) {
    throw new OptimizelyCliError(
      `Failed to get application: ${response.error?.title ?? 'Unknown error'}`,
    );
  }

  return response.data;
};

const handleExistingApplication = async (
  existingApp: Application,
  app: ApplicationsType,
  host?: string,
): Promise<{ updated: boolean }> => {
  const changes = detectApplicationChanges(existingApp, app);

  if (!changes) return { updated: false };

  await updateApplication(keyOf(app), changes, host);
  return { updated: true };
};

const checkApplicationsWithContent = async (
  applications: ApplicationsType[],
  host?: string,
): Promise<void> => {
  for (const app of applications) {
    const appSpinner = ora(`Checking application "${app.displayName}"`).start();

    try {
      const existingApp = await getApplication(keyOf(app), host);

      if (existingApp) {
        const { updated } = await handleExistingApplication(existingApp, app, host);
        const message =
          updated ?
            `Application "${app.displayName}" updated (${app.key})`
          : `Application "${app.displayName}" is up to date (${app.key})`;
        appSpinner.succeed(chalk.green(message));
        continue;
      }

      validateEntryPoint(app);
      validateInProcessWebsiteFields(app);
      const result = await checkApplication(withDefaultPreviewFormats(app), host);
      appSpinner.succeed(
        chalk.green(`Application "${app.displayName}" created (${result.key})`),
      );
    } catch (error) {
      const errorMessage = (error as Error).message;
      appSpinner.fail(chalk.red(`Failed to ensure application "${app.displayName}"`));

      if (errorMessage.includes('No entryPoint')) {
        console.error(
          chalk.dim('Configure entryPoint in application config via content array'),
        );
      }

      if (errorMessage.includes('Invalid fields')) {
        console.error(
          chalk.dim(
            "Fields 'usePreviewTokens', 'previewUrlFormats' and 'componentPreviewUrlFormats' are only valid for type 'website'",
          ),
        );
      }

      if (errorMessage.includes('entry points cannot overlap')) {
        console.error(
          chalk.dim(
            `The entry point for "${app.displayName}" is already in use by another application.\nEach entry point can only be assigned to one application.\nTo fix: either use a different entry point or remove/update the conflicting application in CMS.`,
          ),
        );
      }

      throw error;
    }
  }
};

/**
 * Ensures an application exists. Creates it if not present.
 * Returns the application key.
 */
export const checkApplication = async (
  application: ApplicationsType,
  host?: string,
): Promise<{ key: string; existed: boolean }> => {
  const key = keyOf(application);

  const existing = await getApplication(key, host);
  if (existing) return { key, existed: true };

  const created = await createApplication(application as unknown as Application, host);
  if (!created?.key) {
    throw new OptimizelyCliError('Failed to create application: no key returned');
  }

  return { key: created.key, existed: false };
};

/**
 * Checks if applications exist and processes content/creates apps if needed.
 * Returns true if all apps already existed (skipped processing).
 */
export const checkApplications = async (
  applications: ApplicationsType[],
  contentArray: ContentConfig[] | undefined,
  host?: string,
): Promise<boolean> => {
  if (applications.length === 0) return true;

  const checkSpinner = ora('Checking applications').start();
  const existingApps = await Promise.all(
    applications.map(app => getApplication(keyOf(app), host)),
  );
  const hasEveryApp = existingApps.every(app => app !== undefined);

  if (hasEveryApp) {
    checkSpinner.succeed(chalk.green('All applications exist, checking for updates'));
  } else {
    checkSpinner.info(chalk.blue('Some applications need setup'));
  }

  const { processContentWithApplications } = await import('./contentService.js');

  const contentSpinner = ora('Processing content configuration').start();
  try {
    await processContentWithApplications(contentArray ?? [], applications, host);
    contentSpinner.succeed(chalk.green('Content configuration processed'));
  } catch (error) {
    contentSpinner.fail(chalk.red('Failed to process content configuration'));
    throw error;
  }

  await checkApplicationsWithContent(applications, host);

  return false;
};
