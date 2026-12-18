import { normalizeItem } from './contentNodes.js';
import { type FormNodeOptions, resolveFormNodes } from './formNodes.js';
import type { GraphClientContext } from './options.js';
import { applyTaxonomy } from './taxonomy.js';

type FinishOptions = FormNodeOptions & {
  /** The `resolveTaxonomy` query option. Applies only when taxonomy is enabled. */
  resolveTaxonomy?: boolean;
  /** The locale to resolve taxonomy terms in. */
  locale?: string;
};

/**
 * Turns raw Graph content, one item or a list, into the shape renderers expect:
 * normalized, with unresolved forms fetched and categories applied.
 */
export async function finishContent(
  context: GraphClientContext,
  content: unknown,
  { resolveTaxonomy, locale, ...formOptions }: FinishOptions,
): Promise<unknown> {
  const normalized =
    Array.isArray(content) ?
      content.map(item => normalizeItem(context.platform, item))
    : normalizeItem(context.platform, content);

  // One pass over a whole list fetches a form shared by several items only once.
  const withForms = await resolveFormNodes(context, normalized, formOptions);

  return applyTaxonomy(context, withForms, {
    resolve: !!resolveTaxonomy && !!formOptions.taxonomyEnabled,
    locale,
  });
}
