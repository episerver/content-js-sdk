import type { defaultElementTypeMap } from './defaultMaps.js';
import { decode } from './htmlDecode/index.js';

export { defaultElementTypeMap, defaultMarkTypeMap } from './defaultMaps.js';

/**
 * Base element properties shared by all element types
 */
export type BaseElement = {
  children: Node[];
  class?: string; // allow headless CMS to pass CSS classes
  [key: string]: unknown; // custom attributes
};

/**
 * Generic element for types that don't need special properties
 */
export type GenericElement = {
  type: GenericElementType;
} & BaseElement;

/**
 * Link element with required href (mapped from url)
 */
export type LinkElement = {
  type: 'link';
  url: string; // Required for links - will be mapped to href
  target?: '_blank' | '_self' | '_parent' | '_top';
  rel?: string;
  title?: string;
} & BaseElement;

/**
 * Image element with required src (mapped from url)
 */
export type ImageElement = {
  type: 'image';
  url: string; // Required for images - will be mapped to src
  alt?: string;
  title?: string;
  width?: number | string;
  height?: number | string;
  loading?: 'lazy' | 'eager';
} & BaseElement;

/**
 * Table element with table-specific attributes
 */
export type TableElement = {
  type: 'table';
  border?: string | number;
  cellpadding?: string | number;
  cellspacing?: string | number;
  width?: string | number;
  height?: string | number;
} & BaseElement;

/**
 * Table cell elements with table-specific attributes
 */
export type TableCellElement = {
  type: 'td' | 'th';
  colspan?: number;
  rowspan?: number;
  scope?: 'col' | 'row' | 'colgroup' | 'rowgroup';
} & BaseElement;

/**
 * Element node (blocks and inline elements) - Discriminated Union
 * Based on Slate.js JSON structure with type-specific properties
 */
export type Element =
  | GenericElement
  | LinkElement
  | ImageElement
  | TableElement
  | TableCellElement;

/**
 * Text node with formatting marks
 * Based on Slate.js JSON structure
 */
export type Text = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  strikethrough?: boolean;
  [key: string]: unknown; // allow custom marks (e.g., highlight, color)
};

/**
 * Union type for all possible nodes (text or element)
 * Based on Slate.js JSON structure
 */
export type Node = Text | Element;

/**
 * Type guard to check if a node is a text node
 */
export const isText = (node: Node): node is Text =>
  'text' in node && node.text !== undefined;

/**
 * Type guard to check if a node is an element node
 */
export const isElement = (node: Node): node is Element => !isText(node);

/**
 * Props for element renderer components (framework-agnostic)
 */
export type BaseElementRendererProps = {
  element: Element;
  attributes?: Record<string, unknown>;
  text?: string; // Enhanced API - direct text access (optional for backward compatibility)
};

/**
 * Props for leaf renderer components (framework-agnostic)
 */
export type BaseLeafRendererProps = {
  leaf: Text;
  attributes?: Record<string, unknown>;
  text?: string; // Enhanced API - direct text access (optional for backward compatibility)
};

/**
 * Generic mapping from element types to renderer components
 * Can be specialized for each framework: ElementMap<ReactComponent>, ElementMap<VueComponent>, etc.
 */
export type BaseElementMap<TRenderer = unknown> = {
  [K in ElementType]?: TRenderer;
} & {
  [key: string]: TRenderer;
};

/**
 * Generic mapping from leaf mark types to renderer components
 * Can be specialized for each framework: LeafMap<ReactComponent>, LeafMap<VueComponent>, etc.
 */
export type BaseLeafMap<TRenderer = unknown> = {
  [K in MarkType]?: TRenderer;
} & {
  [key: string]: TRenderer;
};

/**
 * Resolves the top-level nodes of a RichText value.
 *
 * Graph returns the `json` field either as an object or as a serialized JSON
 * string depending on the CMS version, so both are normalized here. Anything
 * that does not resolve to a node array renders as nothing.
 */
export function resolveRichTextNodes(content?: RichTextPropsBase['content']): Node[] {
  let value = content;

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }

  return Array.isArray((value as { children?: Node[] })?.children) ?
      (value as { children: Node[] }).children
    : [];
}

/**
 * Generic props for RichText component (framework-agnostic)
 * Can be specialized for each framework with specific renderer types
 */
export type RichTextPropsBase<TElementRenderer = unknown, TLeafRenderer = unknown> = {
  /**
   * Slate.js compatible JSON content to render.
   *
   * Graph may return the `json` field either as an object or as a serialized
   * JSON string, so both are accepted here.
   */
  content?:
    | {
        type: 'richText';
        children: Node[];
      }
    | string;

  /**
   * Custom components for rendering elements by type
   */
  elements?: BaseElementMap<TElementRenderer>;

  /**
   * Custom components for rendering text marks
   */
  leafs?: BaseLeafMap<TLeafRenderer>;

  /**
   * Whether to decode HTML entities in text content
   */
  decodeHtmlEntities?: boolean;
};

/**
 * Available element types in the default implementation
 * Derived from the actual Element discriminated union to ensure consistency
 */
export type ElementType = Element['type'];

/**
 * Available text marks in the default implementation
 */
export type MarkType = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code';

/**
 * Configuration for creating HTML components
 */
export type HtmlComponentConfig = {
  selfClosing?: boolean;
  attributes?: Record<string, unknown>;
  className?: string;
};

/**
 * Framework-agnostic renderer configuration
 */
export type RendererConfig<TElement = unknown, TText = unknown> = {
  elements?: Record<string, TElement>;
  leafs?: Record<string, TText>;
  unknownElementFallback?: string | TElement;
  decodeHtmlEntities?: boolean;
};

// Reserved props that should not be passed as HTML attributes
export const RESERVED_PROPS = new Set(['url', 'children', 'type', 'internal', 'base']);

/**
 * Maps CMS attributes to standard HTML attributes
 */
export function mapAttributes(node: Element): Record<string, unknown> {
  const nodeProps: Record<string, unknown> = Object.fromEntries(
    Object.entries(node).filter(([key]) => !RESERVED_PROPS.has(key)),
  );

  // Map `class` attribute (standard HTML)
  if ('class' in node) {
    nodeProps.class = node.class;
  }

  // Map URL-ish attributes based on specific element types (type-safe)
  switch (node.type) {
    case 'link':
      nodeProps.href = node.url;
      if (node.target) nodeProps.target = node.target;
      if (node.rel) nodeProps.rel = node.rel;
      if (node.title) nodeProps.title = node.title;
      break;
    case 'image':
      nodeProps.src = node.url;
      if (node.alt) nodeProps.alt = node.alt;
      if (node.title) nodeProps.title = node.title;
      if (node.width) nodeProps.width = node.width;
      if (node.height) nodeProps.height = node.height;
      if (node.loading) nodeProps.loading = node.loading;
      break;
    case 'table':
      if (node.border) nodeProps.border = node.border;
      if (node.cellpadding) nodeProps.cellpadding = node.cellpadding;
      if (node.cellspacing) nodeProps.cellspacing = node.cellspacing;
      if (node.width) nodeProps.width = node.width;
      if (node.height) nodeProps.height = node.height;
      break;
    case 'td':
    case 'th':
      if (node.colspan) nodeProps.colspan = node.colspan;
      if (node.rowspan) nodeProps.rowspan = node.rowspan;
      if (node.scope) nodeProps.scope = node.scope;
      break;
    default:
      // For generic elements, check if they have a url and map it as data-url
      if ('url' in node && node.url) {
        nodeProps['data-url'] = node.url;
      }
      break;
  }

  return nodeProps;
}

/**
 * Gets text marks from a text node
 */
export const getTextMarks = (leaf: Text): string[] =>
  Object.keys(leaf).filter(key => key !== 'text' && leaf[key] === true);

/**
 * Extracts plain text content from element children recursively
 * This provides a developer-friendly way to access text without traversing the tree
 */
export const extractTextContent = (children: Node[]): string =>
  children
    .map(child => (isText(child) ? child.text : extractTextContent(child.children)))
    .join('');

/**
 * Creates type-safe element data based on element type and attributes
 * This is a utility function that can be used by framework-specific renderers
 */
export function createElementData(
  type: string,
  attributes: Record<string, unknown> = {},
): Element {
  const baseProps = { children: [], ...attributes };

  switch (type) {
    case 'link':
      return {
        type: 'link',
        url: (attributes.url as string) || (attributes.href as string) || '',
        target: attributes.target as LinkElement['target'],
        rel: attributes.rel as string,
        title: attributes.title as string,
        ...baseProps,
      };
    case 'image':
      return {
        type: 'image',
        url: (attributes.url as string) || (attributes.src as string) || '',
        alt: attributes.alt as string,
        title: attributes.title as string,
        width: attributes.width as number | string,
        height: attributes.height as number | string,
        loading: attributes.loading as 'lazy' | 'eager',
        ...baseProps,
      };
    case 'table':
      return {
        type: 'table',
        border: attributes.border as string | number,
        cellpadding: attributes.cellpadding as string | number,
        cellspacing: attributes.cellspacing as string | number,
        width: attributes.width as string | number,
        height: attributes.height as string | number,
        ...baseProps,
      };
    case 'td':
    case 'th':
      return {
        type: type as 'td' | 'th',
        colspan: attributes.colspan as number,
        rowspan: attributes.rowspan as number,
        scope: attributes.scope as TableCellElement['scope'],
        ...baseProps,
      };
    default:
      return { type: type as GenericElementType, ...baseProps };
  }
}

/**
 * Decode HTML entities using custom htmlDecode implementation
 */
export const decodeHtml = (input: string): string => decode(input);

/**
 * Framework-agnostic rendering traversal logic
 * Returns a tree structure that can be consumed by any framework
 */
export type RenderNode = {
  type: 'element' | 'text';
  content?: string; // for text nodes
  elementType?: string; // for element nodes
  attributes?: Record<string, unknown>; // for element nodes
  marks?: string[]; // for text nodes
  children?: RenderNode[];
};

/**
 * Converts Slate JSON to framework-agnostic render tree
 */
export function buildRenderTree(
  nodes: Node[],
  config: RendererConfig = {},
): RenderNode[] {
  if (!Array.isArray(nodes)) {
    return [];
  }
  return nodes.map(node => buildRenderNode(node, config));
}

function buildRenderNode(node: Node, config: RendererConfig): RenderNode {
  if (isText(node)) {
    const content =
      config.decodeHtmlEntities && typeof node.text === 'string' ?
        decodeHtml(node.text)
      : node.text;

    return {
      type: 'text',
      content,
      marks: getTextMarks(node),
    };
  }
  return {
    type: 'element',
    elementType: node.type,
    attributes: mapAttributes(node),
    children: buildRenderTree(node.children, config),
  };
}

/**
 * Available types for generic elements that don't need special properties
 * Derived from defaultElementTypeMap, excluding elements with specialized interfaces
 */
export type GenericElementType = Exclude<
  keyof typeof defaultElementTypeMap,
  'link' | 'image' | 'td' | 'th'
>;
