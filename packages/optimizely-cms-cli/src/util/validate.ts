import { OptimizelyCliError } from '../service/error.js';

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
export function validateRequiredStringField(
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
