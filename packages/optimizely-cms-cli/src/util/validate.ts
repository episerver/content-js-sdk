import { ContentTypes, isContract } from '@optimizely/cms-sdk';
import type {
  ApplicationHostType,
  ApplicationsType,
} from '@optimizely/cms-sdk/buildConfig';
import chalk from 'chalk';
import { OptimizelyCliError } from '../service/error.js';

type AnyContentType = ContentTypes.AnyContentType;

const REQUIRED_APPLICATION_FIELDS: Array<
  keyof Pick<ApplicationsType, 'key' | 'displayName' | 'type'>
> = ['key', 'displayName', 'type'];

const REQUIRED_HOST_FIELDS: Array<keyof Pick<ApplicationHostType, 'authority'>> = [
  'authority',
];

/** Whether a key is not alphanumeric, or starts with a number or underscore */
export const isKeyInvalid = (key: string): boolean =>
  !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) || /^_/.test(key);

/**
 * Validates that a field is a non-empty string.
 *
 * @param value - The value to validate
 * @param location.fieldName - The name of the field being validated
 * @param location.context - The context (e.g., "applications", "propertyGroups")
 * @param location.index - The index of the item in the array
 * @throws {OptimizelyCliError} If the value is missing, not a string, or empty after trimming
 */
function validateRequiredStringField(
  value: unknown,
  { fieldName, context, index }: { fieldName: string; context: string; index: number },
): void {
  if (!value || typeof value !== 'string' || value.trim() === '') {
    // Extract singular form: "applications" -> "Application"
    const singularContext = context.charAt(0).toUpperCase() + context.slice(1, -1);
    throw new OptimizelyCliError(
      `Error in ${context}: ${singularContext} at index ${index} has an empty or missing "${fieldName}" field`,
    );
  }
}

/**
 * Base types a preview URL can be keyed by. Folders are left out: they organise
 * content in the CMS and are never rendered, so there is nothing to preview.
 */
const PREVIEWABLE_BASE_TYPES: readonly string[] = ContentTypes.ALL_BASE_TYPES.filter(
  baseType => baseType !== '_folder',
);

/** The key that applies to everything without an entry of its own. */
const PREVIEW_FALLBACK_KEY = 'any';

const getComponentPreviewUrlFormats = (app: ApplicationsType) =>
  'componentPreviewUrlFormats' in app ? app.componentPreviewUrlFormats : undefined;

/**
 * Checks that every `componentPreviewUrlFormats` key names something
 * previewable: the `any` fallback, a base type, or a content type defined in
 * this project.
 *
 * A key that matches none of those is a typo or a stale name, and the CMS
 * silently ignores it — so the preview the developer thought they configured
 * never appears.
 */
function validateComponentPreviewUrlFormats(
  app: ApplicationsType,
  previewableKeys: Set<string>,
): void {
  const formats = getComponentPreviewUrlFormats(app);
  if (!formats) return;

  const invalidKeys = Object.keys(formats).filter(
    key =>
      key !== PREVIEW_FALLBACK_KEY &&
      !PREVIEWABLE_BASE_TYPES.includes(key) &&
      !previewableKeys.has(key),
  );

  if (invalidKeys.length === 0) return;

  throw new OptimizelyCliError(
    `Validation error: application "${app.key}" has componentPreviewUrlFormats keys that name nothing previewable: ${invalidKeys.join(', ')}.\n` +
      `Each key is either a content type key from your project, or one of: ${[PREVIEW_FALLBACK_KEY, ...PREVIEWABLE_BASE_TYPES].join(', ')}.`,
  );
}

/**
 * The content types a preview URL may be keyed by: everything in the project
 * except contracts, which are not content, and folders, which are not rendered.
 *
 * A content type that opted out with `componentPreview: false` stays in here.
 * Naming it is not a typo, it is a contradiction, and
 * {@linkcode expandComponentPreviewUrlFormats} warns about it instead.
 */
export const previewableContentTypeKeys = (contentTypes: AnyContentType[]): Set<string> =>
  new Set(
    contentTypes
      .filter(
        contentType => !isContract(contentType) && contentType.baseType !== '_folder',
      )
      .map(contentType => contentType.key),
  );

/** Whether a content type can be previewed on its own. */
const isPreviewable = (contentType: AnyContentType): boolean =>
  !isContract(contentType) &&
  contentType.baseType !== '_folder' &&
  contentType.componentPreview !== false;

/**
 * Resolves `componentPreviewUrlFormats` into one entry per content type.
 *
 * The CMS has no `componentPreview` field, so it cannot know that a content
 * type opted out of a base type's entry. Sending it `_component` would offer a
 * preview for every component including that one. Expanding here keeps the
 * decision on this side: the CMS receives the content types that really are
 * previewable, and nothing else.
 *
 * The cost is that a base type covers the content types this project knows at
 * push time. One added elsewhere against the same CMS is not included until
 * someone pushes again.
 */
export const expandComponentPreviewUrlFormats = (
  applications: ApplicationsType[],
  contentTypes: AnyContentType[],
): ApplicationsType[] =>
  applications.map(app => {
    const formats = getComponentPreviewUrlFormats(app);
    if (!formats) return app;

    // Saying both "preview it here" and "never preview it" is a mistake worth
    // naming. The content type wins: it is the more specific statement, and it
    // sits with the component rather than in the config file.
    const contradictoryKeys = contentTypes
      .filter(contentType => contentType.componentPreview === false)
      .map(contentType => contentType.key)
      .filter(key => key in formats);

    if (contradictoryKeys.length > 0) {
      const [is, it] = contradictoryKeys.length === 1 ? ['is', 'it'] : ['are', 'them'];

      console.warn(
        chalk.yellow(
          `Warning: ${contradictoryKeys.join(', ')} ${is} named in componentPreviewUrlFormats of application "${app.key}" but set componentPreview: false. No preview URL is pushed for ${it}.`,
        ),
      );
    }

    const componentPreviewUrlFormats = Object.fromEntries(
      contentTypes.filter(isPreviewable).flatMap(contentType => {
        // Most specific first: the content type's own entry, then its base
        // type's, then the fallback.
        const url =
          formats[contentType.key] ??
          formats[contentType.baseType] ??
          formats[PREVIEW_FALLBACK_KEY];

        return url ? [[contentType.key, url] as const] : [];
      }),
    );

    return { ...app, componentPreviewUrlFormats };
  });

function validateApplication(
  app: ApplicationsType,
  index: number,
  previewableKeys: Set<string>,
): void {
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

  validateComponentPreviewUrlFormats(app, previewableKeys);
}

/**
 * Validates the configured applications; those without an entry point need content.
 *
 * `previewableKeys` are the content type keys a `componentPreviewUrlFormats` entry
 * may name; leave it out to check the keys against base types alone.
 */
export const validateApplications = (
  applications: ApplicationsType[],
  content?: unknown[],
  previewableKeys: Set<string> = new Set(),
): ApplicationsType[] => {
  if (!Array.isArray(applications)) {
    throw new OptimizelyCliError(
      'Validation error: "applications" must be an array in the config file',
    );
  }

  for (const [index, app] of applications.entries()) {
    validateApplication(app, index, previewableKeys);
  }

  // an application without entryPoint gets it from the content config
  if (applications.some(app => !app.entryPoint) && !content) {
    throw new OptimizelyCliError(
      'Content configuration required when applications defined without entryPoint. Either configure entryPoint in application OR configure content array',
    );
  }

  return applications;
};
