/**
 * Annotations: guidance about one content type for AI agents (instructions and labels).
 * They are synced to Opal (ADS) and are never sent to the CMS.
 *
 * Label names are the Opal component label vocabulary, version 0.0.1
 * (`GET /instructions-service/api/v1/design-systems/taxonomy/versions/0.0.1`). The list is
 * copied by hand. Opal validates against its current version, so update it when a new
 * version ships. Not the same thing as the CMS taxonomy categories in the Graph client.
 */

/** Where the component sits in the page */
export type RoleLabel =
  | 'overlay'
  | 'header'
  | 'footer'
  | 'hero'
  | 'collection'
  | 'section'
  | 'block';

/** Why the component is there */
export type IntentLabel =
  | 'introduce'
  | 'explain'
  | 'inspire'
  | 'promote'
  | 'prove'
  | 'compare'
  | 'convert'
  | 'navigate'
  | 'connect'
  | 'notify'
  | 'disclose';

/** What the component carries */
export type ContentTypeLabel =
  | 'heading'
  | 'richtext'
  | 'image'
  | 'video'
  | 'logo'
  | 'embed'
  | 'link'
  | 'form'
  | 'quote'
  | 'stat'
  | 'feature'
  | 'sequence'
  | 'faq'
  | 'table'
  | 'pricing'
  | 'article'
  | 'product'
  | 'event'
  | 'document'
  | 'profile'
  | 'contact'
  | 'slot';

/**
 * A complete label set. Opal rejects a set that misses an axis, so all three are required.
 * Duplicates are not caught by the types; Opal rejects them.
 */
export type ComponentLabels = {
  /** Exactly one */
  role: RoleLabel;
  /** One or two, or `['any']` on its own */
  intent: readonly ['any'] | readonly [IntentLabel] | readonly [IntentLabel, IntentLabel];
  /** One or more, or `['none']` on its own */
  contentType: readonly ['none'] | readonly [ContentTypeLabel, ...ContentTypeLabel[]];
};

export type ContentTypeAnnotations = {
  /** Free-text guidance for an AI agent, at most 4000 characters */
  instructions?: string;
  /** Leave out to send no labels. Omitting never clears labels stored in Opal */
  labels?: ComponentLabels;
};
