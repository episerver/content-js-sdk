/**
 * Framework-neutral classification of rich-text element attributes.
 *
 * The CMS emits HTML-ish attributes on rich-text nodes, some of which are really
 * CSS declarations. Deciding which is which does not depend on the framework;
 * only the shape they are finally written in does, so each binding maps the
 * result onto its own prop names.
 *
 * @module
 */

import { withPreviewToken } from '../../util/preview.js';
import { getContextData } from '../../context/config.js';
import {
  buildRenderTree,
  defaultElementTypeMap,
  defaultMarkTypeMap,
  resolveRichTextNodes,
  type ImageElement,
  type LinkElement,
  type RenderNode,
  type RichTextPropsBase,
} from '../../components/richText/renderer.js';
import { CSS_PROPERTIES } from './cssProperties.js';

/**
 * HTML attributes whose value carries no meaning: presence alone is the state.
 * Frameworks that bind these as properties need a real boolean, not the `""`
 * the CMS emits for a bare attribute.
 */
const BOOLEAN_ATTRIBUTES = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'checked',
  'controls',
  'defer',
  'disabled',
  'formnovalidate',
  'hidden',
  'inert',
  'ismap',
  'itemscope',
  'loop',
  'multiple',
  'muted',
  'nomodule',
  'novalidate',
  'open',
  'playsinline',
  'readonly',
  'required',
  'reversed',
  'selected',
]);

/** Whether an attribute is a boolean one, by its HTML name in any casing. */
export const isBooleanAttribute = (name: string): boolean =>
  BOOLEAN_ATTRIBUTES.has(name.toLowerCase());

/** A boolean attribute is true when present, whatever its value — except the literal "false". */
export const isAttributeSet = (value: unknown): boolean =>
  typeof value === 'boolean' ? value : value !== 'false' && value != null;

/** Properties that can be either HTML attributes or CSS properties depending on context */
const DUAL_PURPOSE_PROPERTIES = new Set(['border', 'width', 'height']);

/** Element types that should treat dual-purpose properties as HTML attributes */
const HTML_ATTRIBUTE_ELEMENTS = new Set(['table', 'img', 'input', 'canvas']);

const kebabToCamelCase = (str: string): string =>
  str.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

const isHtmlAttributeContext = (key: string, elementType?: string): boolean =>
  DUAL_PURPOSE_PROPERTIES.has(key.toLowerCase()) &&
  !!elementType &&
  HTML_ATTRIBUTE_ELEMENTS.has(elementType);

// Also resolves old CMS shorthand keys missing the "text-" prefix ("decoration").
const resolveCssProperty = (key: string): string | undefined => {
  const lowerKey = key.toLowerCase();
  if (DUAL_PURPOSE_PROPERTIES.has(lowerKey) || CSS_PROPERTIES.has(lowerKey)) {
    return lowerKey;
  }
  if (CSS_PROPERTIES.has(`text-${lowerKey}`)) return `text-${lowerKey}`;
  return undefined;
};

const parseStyleString = (styleString: string): Record<string, string> =>
  styleString.split(';').reduce<Record<string, string>>((acc, declaration) => {
    const colonIndex = declaration.indexOf(':');
    if (colonIndex === -1) return acc;

    const property = declaration.slice(0, colonIndex).trim();
    const value = declaration.slice(colonIndex + 1).trim();

    if (!property || !value) return acc;

    return { ...acc, [kebabToCamelCase(property)]: value };
  }, {});

export type SplitAttributes = {
  /** HTML attributes, under the names the CMS gave them. */
  attributes: Record<string, unknown>;
  /** CSS declarations, camelCased, including any parsed from a `style` string. */
  style: Record<string, string>;
};

/**
 * Separates a rich-text node's attributes into HTML attributes and CSS
 * declarations. `border`, `width` and `height` stay attributes on
 * `table`/`img`/`input`/`canvas` and become styles everywhere else.
 */
export const splitAttributes = (
  attributes: Record<string, unknown>,
  elementType?: string,
): SplitAttributes =>
  Object.entries(attributes).reduce<SplitAttributes>(
    (acc, [key, value]) => {
      const cssKey =
        isHtmlAttributeContext(key, elementType) ? undefined : resolveCssProperty(key);

      if (cssKey) {
        return {
          ...acc,
          style: { ...acc.style, [kebabToCamelCase(cssKey)]: String(value) },
        };
      }
      if (key === 'style' && typeof value === 'string') {
        return { ...acc, style: { ...acc.style, ...parseStyleString(value) } };
      }
      return { ...acc, attributes: { ...acc.attributes, [key]: value } };
    },
    { attributes: {}, style: {} },
  );

type LinkAttributes = {
  href: string;
  target: LinkElement['target'];
  rel: string | undefined;
  title: string | undefined;
};

type ImageAttributes = {
  src: string;
  alt: string | undefined;
  title: string | undefined;
  width: ImageElement['width'];
  height: ImageElement['height'];
  loading: ImageElement['loading'];
};

/** The attributes a link element contributes, on top of its generic ones. */
export const getLinkAttributes = (element: LinkElement): LinkAttributes => ({
  href: element.url,
  target: element.target,
  rel: element.rel,
  title: element.title,
});

// Throws when no context adapter is configured, a legitimate state for an app that never previews.
function readMediaToken(): string | undefined {
  try {
    return getContextData('mediaToken');
  } catch {
    return undefined;
  }
}

/** The attributes an image element contributes, with the preview token applied. */
export const getImageAttributes = (element: ImageElement): ImageAttributes => ({
  src: withPreviewToken(element.url, readMediaToken()),
  alt: element.alt,
  title: element.title,
  width: element.width,
  height: element.height,
  loading: element.loading,
});

/** The render tree for rich-text content, given as the document object or its JSON string. */
export const getRichTextTree = (
  content: RichTextPropsBase['content'],
  { decodeHtmlEntities = true }: { decodeHtmlEntities?: boolean } = {},
): RenderNode[] => buildRenderTree(resolveRichTextNodes(content), { decodeHtmlEntities });

export type RichTextElement = SplitAttributes & {
  tag: string;
  /** Rendered without children, like `img` or `br`. */
  selfClosing: boolean;
};

/** The tag, attributes and styles for a rich-text element node, with the image preview token applied. */
export function getRichTextElement(node: RenderNode): RichTextElement {
  const elementType = node.elementType?.toLowerCase() ?? '';
  const { tag, config } = defaultElementTypeMap[elementType] ?? { tag: 'span' };
  const source = node.attributes ?? {};
  // `buildRenderTree` has already mapped the image `url` to `src`.
  const attributes =
    elementType === 'image' && source.src ?
      { ...source, src: withPreviewToken(String(source.src), readMediaToken()) }
    : source;

  return { tag, selfClosing: !!config?.selfClosing, ...splitAttributes(attributes, tag) };
}

/** The tag for a rich-text mark such as `bold`, or `span` when it is unknown. */
export const getMarkTag = (mark: string): string =>
  defaultMarkTypeMap[mark.toLowerCase()] ?? 'span';

const toKebabCase = (property: string) =>
  property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

/** Writes a camelCased style object as a CSS declaration string, or `undefined` when empty. */
export const toStyleString = (style: Record<string, string>): string | undefined =>
  Object.entries(style)
    .map(([property, value]) => `${toKebabCase(property)}: ${value}`)
    .join('; ') || undefined;
