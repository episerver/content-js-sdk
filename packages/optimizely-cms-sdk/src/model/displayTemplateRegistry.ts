import type { DisplayTemplate } from './displayTemplates.js';

let registeredTemplates: DisplayTemplate[] = [];

/** Initializes the content type registry */
export const init = (registry: DisplayTemplate[]): void => {
  registeredTemplates = registry;
};

/** Get the DisplayTemplate from a template name */
export const getDisplayTemplate = (name: string): DisplayTemplate | undefined =>
  registeredTemplates.find(c => c.key === name);

/**
 * Get the tag of a {@linkcode DisplayTemplate}. Returns undefined if
 * the DisplayTemplate doesn't exist or it doesn't have any tag
 *
 * @param key DisplayTemplate's key
 */
export function getDisplayTemplateTag(key?: string | null): string | undefined {
  if (key) {
    return getDisplayTemplate(key)?.tag;
  }
}

/** Get all the DisplayTemplates */
export const getAllDisplayTemplates = (): DisplayTemplate[] => registeredTemplates;

/** Get the DisplayTemplate from a tag */
export const getDisplayTemplateByTag = (tag: string): DisplayTemplate[] =>
  registeredTemplates.filter(c => c.tag === tag);
