import type {
  ApplicationHostType,
  ApplicationsType,
} from '@optimizely/cms-sdk/buildConfig';
import { OptimizelyCliError } from '../service/error.js';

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

/** Validates the configured applications; those without an entry point need content. */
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
  if (applications.some(app => !app.entryPoint) && !content) {
    throw new OptimizelyCliError(
      'Content configuration required when applications defined without entryPoint. Either configure entryPoint in application OR configure content array',
    );
  }

  return applications;
};
