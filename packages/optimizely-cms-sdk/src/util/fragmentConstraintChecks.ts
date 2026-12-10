import type { AnyProperty } from '../model/properties.js';
import { DEFAULT_MAX_FRAGMENT_THRESHOLD } from '../graph/constants.js';
import { GraphFragmentThresholdError } from '../graph/error.js';

const arePropertyConstraintsMissing = (property: AnyProperty): boolean =>
  property.type === 'content' &&
  !(
    ('allowedTypes' in property && property.allowedTypes?.length) ||
    ('restrictedTypes' in property && property.restrictedTypes?.length)
  );

const areItemConstraintsMissing = (property: AnyProperty): boolean =>
  property.type === 'array' &&
  !(
    ('allowedTypes' in property.items && property.items.allowedTypes?.length) ||
    ('restrictedTypes' in property.items && property.items.restrictedTypes?.length)
  );

/**
 * Throws if a content property has no type constraints and generated fragments exceed the threshold.
 */
export function checkTypeConstraintIssues(
  property: AnyProperty,
  {
    rootName,
    extraFragments,
    maxThreshold = DEFAULT_MAX_FRAGMENT_THRESHOLD,
  }: { rootName: string; extraFragments: string[]; maxThreshold?: number },
): void {
  if (
    (arePropertyConstraintsMissing(property) || areItemConstraintsMissing(property)) &&
    extraFragments.length > maxThreshold
  ) {
    throw new GraphFragmentThresholdError(rootName, extraFragments.length, maxThreshold);
  }
}
