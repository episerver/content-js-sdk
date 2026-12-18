import type { AnyContentType } from '../service/utils.js';
import type { ManifestContentType } from '../util/manifest.js';
import {
  transformProperties,
  validateContentTypeKey,
  normalizeMayContainTypes,
} from '../util/mapping.js';
import chalk from 'chalk';

function convertExtendsToContracts(contentType: AnyContentType): string[] | undefined {
  if (!contentType.extends) return undefined;
  const extendsArr =
    Array.isArray(contentType.extends) ? contentType.extends : [contentType.extends];
  if (extendsArr.length === 0) return undefined;

  return extendsArr.map(contract => contract.key);
}

/**
 * Transforms a content type object to a manifest format.
 * Validates the content type key and formats its properties.
 * @param contentType - The content type object to transform.
 * @param allowedKeys - Set of valid content type keys for validation.
 * @returns
 */
function transformContentType(
  contentType: AnyContentType,
  allowedKeys?: Set<string>,
): ManifestContentType {
  validateContentTypeKey(contentType.key);

  const { key, properties = {} } = contentType;
  // Parse the content type, excluding 'extends' from the content type.
  // `componentPreview` decides what the CLI pushes as a preview URL, and `annotations`
  // is synced to Opal. The CMS has no field for either.
  const {
    extends: _,
    componentPreview: isOptedOut,
    ...withAnnotations
  } = normalizeMayContainTypes(contentType, allowedKeys);
  const { annotations: unusedAnnotations, ...parsedContentType } = withAnnotations;
  const formattedProperties = transformProperties(properties, key);
  const contracts = convertExtendsToContracts(contentType);

  return {
    ...parsedContentType,
    // an empty icon means "no icon": omit it rather than sending a blank value
    icon: parsedContentType.icon === '' ? undefined : parsedContentType.icon,
    properties: formattedProperties,
    ...(contracts ? { contracts } : {}),
  };
}

/**
 * Maps an array of content types to a manifest format.
 * Validates string entries in mayContainTypes against known content type keys.
 * Deduplicates content types by key, keeping the first occurrence.
 * @param contentTypes - Array of content types to transform.
 * @returns An array of transformed content types.
 */
export function mapContentToManifest(
  contentTypes: AnyContentType[],
): ManifestContentType[] {
  // Deduplicate by key, keeping the first occurrence
  const seenKeys = new Set<string>();
  const duplicateKeys = new Set<string>();
  const deduplicatedContentTypes: AnyContentType[] = [];

  for (const contentType of contentTypes) {
    if (seenKeys.has(contentType.key)) {
      duplicateKeys.add(contentType.key);
    } else {
      seenKeys.add(contentType.key);
      deduplicatedContentTypes.push(contentType);
    }
  }

  // Warn about duplicates
  if (duplicateKeys.size > 0) {
    console.warn(
      chalk.yellow(
        `Warning: Duplicate content type keys found: ${Array.from(duplicateKeys).join(', ')}. Keeping the first occurrence of each.`,
      ),
    );
  }

  const allowedKeys = new Set(deduplicatedContentTypes.map(it => it.key));
  return deduplicatedContentTypes.map(it => transformContentType(it, allowedKeys));
}
