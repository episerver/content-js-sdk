import type { InferredContentReference } from '../../infer.js';
import { type PreviewContext } from '../../infer.js';
import { withPreviewToken } from '../../util/preview.js';

/** The parts of a content item the preview helpers read. */
type PreviewableContent = {
  __context?: PreviewContext;
  // Callers pass whole content objects; only `__context` is read.
  [key: string]: unknown;
};

type PreviewUtils = {
  /** Get the HTML data attributes required for a property */
  pa: (property?: string | { key: string }) => Record<string, string>;

  /**
   * The URL of a ContentReference's asset, or of a plain URL string.
   * Carries the preview token only when the preview opted in with `forceMediaToken`.
   *
   * @param input - ContentReference from a DAM asset
   * @returns The asset URL, or undefined when there is none
   *
   * @example
   * ```tsx
   * const { src } = getPreviewUtils(content);
   *
   * <img
   *   src={src(content.image)}
   * />
   * ```
   */
  src: (
    input: InferredContentReference | string | null | undefined,
  ) => string | undefined;
};

/** Get context-aware functions for preview */
export const getPreviewUtils = (content: PreviewableContent): PreviewUtils => ({
  pa(property): Record<string, string> {
    if (content.__context?.edit) {
      if (typeof property === 'string') {
        return {
          'data-epi-edit': property,
        };
      } else if (property) {
        return {
          'data-epi-block-id': property.key,
        };
      }

      return {};
    }
    return {};
  },

  src(input) {
    const previewToken = content.__context?.media_token;

    // if input is an object with a URL
    if (typeof input === 'object' && input) {
      // if dam asset is selected the default URL is in input.url.default will be null
      const url = input.url?.default ?? input.item?.Url;
      if (url) {
        return withPreviewToken(url, previewToken);
      }
    }

    // if input is a string URL
    if (typeof input === 'string') {
      return withPreviewToken(input, previewToken);
    }

    return undefined;
  },
});
