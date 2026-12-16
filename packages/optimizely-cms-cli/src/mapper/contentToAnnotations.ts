import type { AnyContentType } from '../service/utils.js';
import {
  contentTypeTarget,
  type AnnotationPatch,
} from '../service/ads/annotationClient.js';

/** Label URIs are `ads://label/<axis>/<name>`. The prefix is unsettled in Opal, so keep it here only */
const LABEL_URI_PREFIX = 'ads://label/';

export type AnnotationDeclaration = { target: string; patch: AnnotationPatch };

/**
 * Collects what content types declare in `annotations`, one entry per annotated content type,
 * ready to be sent to Opal. A content type that declares nothing gives no entry, so a sync
 * never clears what is stored in Opal. Like `mapContentToManifest`, keeps the first of any
 * duplicate key.
 */
export function extractAnnotations(
  contentTypes: AnyContentType[],
): AnnotationDeclaration[] {
  const seen = new Set<string>();
  const declarations: AnnotationDeclaration[] = [];

  for (const { key, annotations } of contentTypes) {
    if (seen.has(key)) continue;
    seen.add(key);

    const patch: AnnotationPatch = {};

    // Blank instructions count as not declared: sending "" would clear them in Opal
    if (annotations?.instructions?.trim()) patch.instructions = annotations.instructions;

    if (annotations?.labels) {
      const { role, intent, contentType } = annotations.labels;
      // Order matters: the first label on an axis is its primary label
      patch.labels = [
        ['role', [role]],
        ['intent', intent],
        ['contentType', contentType],
      ].flatMap(([axis, names]) =>
        // A JS config has no type check: a missing axis is left for Opal to report (422)
        ((names as readonly string[] | undefined) ?? []).map(
          name => `${LABEL_URI_PREFIX}${axis}/${name}`,
        ),
      );
    }

    if (Object.keys(patch).length) {
      declarations.push({ target: contentTypeTarget(key), patch });
    }
  }

  return declarations;
}
