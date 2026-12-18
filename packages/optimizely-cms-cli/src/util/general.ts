import type { Manifest } from './manifest.js';

/** HTTP status codes the CLI handles specifically. */
export const HTTP_STATUS = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  TOO_MANY_REQUESTS: 429,
  UNPROCESSABLE_ENTITY: 422,
  CREATED: 201,
  INTERNAL_SERVER_ERROR: 500,
} as const;

/** Whether an item from the API has a key, which its schema leaves optional. */
export const hasKey = <T extends { key?: string | null }>(
  item: T,
): item is T & { key: string } => Boolean(item.key);

/** Whether a value is a plain object (not null or an array) */
export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Whether both stdin and stdout are terminals, so prompts can be shown */
export const isInteractive = (): boolean =>
  process.stdin.isTTY === true && process.stdout.isTTY === true;

/** Pluralizes a word based on count */
export const pluralize = (count: number, singular: string): string =>
  count !== 1 ? `${singular}s` : singular;

/** Formats manifest counts into a readable summary string */
export const formatCounts = (manifest: {
  contentTypes?: unknown[] | null;
  propertyGroups?: unknown[] | null;
  displayTemplates?: unknown[] | null;
}): string => {
  const contentTypeCount = manifest.contentTypes?.length ?? 0;
  const propertyGroupCount = manifest.propertyGroups?.length ?? 0;
  const displayTemplateCount = manifest.displayTemplates?.length ?? 0;

  return `${contentTypeCount} content ${pluralize(contentTypeCount, 'type')}, ${propertyGroupCount} property ${pluralize(propertyGroupCount, 'group')}, ${displayTemplateCount} display ${pluralize(displayTemplateCount, 'template')}`;
};

/** Validates that response contains a valid contentTypes array */
export const validateManifest = (response: unknown): response is Manifest =>
  typeof response === 'object' &&
  response !== null &&
  'contentTypes' in response &&
  Array.isArray(response.contentTypes);
