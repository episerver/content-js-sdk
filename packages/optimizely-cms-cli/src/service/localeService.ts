import ora from 'ora';
import type { Ora } from 'ora';
import chalk from 'chalk';
import type { components, paths } from './apiSchema/openapi-schema-types.js';
import type { RestApiClient } from './cmsRestClient.js';

type Locale = paths['/locales']['post']['requestBody']['content']['application/json'];
type ProblemDetails = components['schemas']['ProblemDetails'];
type ExistingLocale = { key?: string; isEnabled?: boolean };
type LocaleCategories = {
  toCreate: string[];
  toEnable: string[];
  alreadyEnabled: string[];
};

/**
 * Derives display name from locale key (e.g., "en-US" -> "English (United States)")
 */
const deriveDisplayName = (key: string): string => {
  try {
    const locale = new Intl.DisplayNames(['en'], { type: 'language' });
    return locale.of(key) ?? key;
  } catch {
    return key;
  }
};

const describeError = (error: ProblemDetails): string =>
  error.detail ?? error.title ?? 'Unknown error';

function warnFailure(spinner: Ora, action: string, error: ProblemDetails): void {
  spinner.warn(chalk.yellow(`Failed to ${action}: ${describeError(error)}`));

  for (const { detail, field } of error.errors ?? []) {
    console.log(chalk.dim(`  - ${detail} (field: ${field})`));
  }
}

// splits the configured locales by what the sync has to do with them
function categorizeLocales(
  locale: string[],
  existing: ExistingLocale[],
): LocaleCategories {
  const byKey = new Map(existing.map(it => [it.key, it]));

  return {
    toCreate: locale.filter(it => !byKey.has(it)),
    toEnable: locale.filter(it => byKey.has(it) && !byKey.get(it)?.isEnabled),
    alreadyEnabled: locale.filter(it => byKey.get(it)?.isEnabled),
  };
}

/**
 * Lists the configured locales that are missing or disabled in the CMS; all of them when the
 * CMS can't be read, so the sync runs and reports the problem
 */
export async function findLocalesToSync(
  locale: string[],
  restClient: RestApiClient,
): Promise<string[]> {
  if (locale.length === 0) return [];

  const { data, error } = await restClient.GET('/locales');
  if (error) return locale;

  const { alreadyEnabled } = categorizeLocales(locale, data.items ?? []);
  return locale.filter(it => !alreadyEnabled.includes(it));
}

/**
 * Syncs locales from buildConfig to CMS via REST API
 */
export async function syncLocales(
  locale: string[],
  restClient: RestApiClient,
): Promise<void> {
  // The config file is user JavaScript, so the array is not guaranteed
  if (!Array.isArray(locale) || locale.length === 0) return;

  const spinner = ora('Syncing locales').start();

  // Fetch existing locales
  const listResponse = await restClient.GET('/locales');
  if (listResponse.error) {
    const { error } = listResponse;

    spinner.fail(chalk.red('Failed to fetch existing locales'));
    console.error(chalk.dim(`${error.status ?? ''} ${describeError(error)}`));
    return;
  }

  const { toCreate, toEnable, alreadyEnabled } = categorizeLocales(
    locale,
    listResponse.data.items ?? [],
  );

  let createdCount = 0;
  for (const lang of toCreate) {
    const newLocale: Locale = {
      key: lang,
      displayName: deriveDisplayName(lang),
      isEnabled: true,
      routeSegment: lang.toLowerCase(),
    };

    const { error } = await restClient.POST('/locales', {
      body: newLocale,
      bodySerializer: body => JSON.stringify(body),
    });

    if (error) warnFailure(spinner, `create locale ${lang}`, error);
    else createdCount++;
  }

  // Enable disabled locales that are in config
  let enabledCount = 0;
  for (const lang of toEnable) {
    const { error } = await restClient.PATCH(`/locales/{key}`, {
      params: { path: { key: lang } },
      body: { isEnabled: true },
      bodySerializer: body => JSON.stringify(body),
      headers: {
        'content-type': 'application/merge-patch+json',
      },
    });

    if (error) warnFailure(spinner, `enable locale ${lang}`, error);
    else enabledCount++;
  }

  const failed = toCreate.length - createdCount + toEnable.length - enabledCount;

  spinner.succeed(
    chalk.green(
      `Locales synced: ${createdCount} created, ${enabledCount} enabled, ${alreadyEnabled.length} unchanged${failed > 0 ? `, ${failed} failed` : ''}`,
    ),
  );
}
