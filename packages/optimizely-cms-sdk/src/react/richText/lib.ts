import React from 'react';
import type { PropsWithChildren, JSX } from 'react';
import {
  defaultElementTypeMap,
  defaultMarkTypeMap,
  type BaseElementRendererProps,
  type BaseLeafRendererProps,
  type BaseElementMap,
  type BaseLeafMap,
  type HtmlComponentConfig,
  type RichTextPropsBase,
  type LinkElement,
  type ImageElement,
  type TableElement,
  type TableCellElement,
} from '../../components/richText/renderer.js';
import {
  getImageAttributes,
  getLinkAttributes,
  isAttributeSet,
  isBooleanAttribute,
  splitAttributes,
} from '../../core/richText/attributes.js';

/**
 * React-specific element renderer props (extends shared props with React children)
 */
export type ElementRendererProps = {} & BaseElementRendererProps & PropsWithChildren;

/**
 * React-specific props for link elements with type safety
 */
export type LinkElementProps = {
  element: LinkElement;
} & Omit<BaseElementRendererProps, 'element'> &
  PropsWithChildren;

/**
 * React-specific props for image elements with type safety
 */
export type ImageElementProps = {
  element: ImageElement;
} & Omit<BaseElementRendererProps, 'element'> &
  PropsWithChildren;

/**
 * React-specific props for table elements with type safety
 */
export type TableElementProps = {
  element: TableElement;
} & Omit<BaseElementRendererProps, 'element'> &
  PropsWithChildren;

/**
 * React-specific props for table cell elements with type safety
 */
export type TableCellElementRendererProps = {
  element: TableCellElement;
} & Omit<BaseElementRendererProps, 'element'> &
  PropsWithChildren;

/**
 * Prop type used for custom Element components
 */
export type ElementProps = ElementRendererProps;

/**
 * React-specific leaf renderer props (extends shared props with React children)
 */
export type LeafRendererProps = {} & BaseLeafRendererProps & PropsWithChildren;

/**
 * Prop type used for custom Leaf components
 */
export type LeafProps = LeafRendererProps;

/**
 * React component for rendering Slate elements
 */
export type ElementRenderer = React.ComponentType<ElementRendererProps>;

/**
 * React component for rendering link elements with type safety
 */
export type LinkElementRenderer = React.ComponentType<LinkElementProps>;

/**
 * React component for rendering image elements with type safety
 */
export type ImageElementRenderer = React.ComponentType<ImageElementProps>;

/**
 * React component for rendering table elements with type safety
 */
export type TableElementRenderer = React.ComponentType<TableElementProps>;

/**
 * React component for rendering table cell elements with type safety
 */
export type TableCellElementRenderer = React.ComponentType<TableCellElementRendererProps>;

/**
 * React component for rendering Slate text leaves
 */
export type LeafRenderer = React.ComponentType<LeafRendererProps>;

/**
 * React-specific mapping types (specializes generic types with React components)
 */
export type ElementMap = BaseElementMap<ElementRenderer>;

/**
 * React-specific mapping types (specializes generic types with React components)
 */
export type LeafMap = BaseLeafMap<LeafRenderer>;

/**
 * React-specific RichText props
 */
export type RichTextProps = {} & RichTextPropsBase<ElementRenderer, LeafRenderer> &
  Omit<React.HTMLAttributes<HTMLDivElement>, 'content'>;

/**
 * Maps HTML attribute names to React JSX attribute names
 * Only includes attributes that actually need conversion (camelCase changes or reserved keywords)
 * Attributes that work as-is in React are omitted for better performance
 */
export const HTML_TO_REACT_ATTRS: Record<string, string> = {
  // Reserved keywords (must be mapped)
  class: 'className',
  for: 'htmlFor',

  // Table attributes that need camelCase conversion
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  cellpadding: 'cellPadding',
  cellspacing: 'cellSpacing',

  // Common form/input attributes that need camelCase conversion
  tabindex: 'tabIndex',
  'tab-index': 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  autocomplete: 'autoComplete',
  autofocus: 'autoFocus',
  // Rich text is static markup, so an initial state is all `checked` can mean to React
  checked: 'defaultChecked',
  autoplay: 'autoPlay',
  contenteditable: 'contentEditable',
  'content-editable': 'contentEditable',
  spellcheck: 'spellCheck',
  novalidate: 'noValidate',

  // Media attributes commonly used in rich text
  crossorigin: 'crossOrigin',
  usemap: 'useMap',
  ismap: 'isMap',
  itemscope: 'itemScope',
  nomodule: 'noModule',
  allowfullscreen: 'allowFullScreen',
  frameborder: 'frameBorder',
  playsinline: 'playsInline',
  srcset: 'srcSet',
  srcdoc: 'srcDoc',
  srclang: 'srcLang',

  // Meta attributes
  'accept-charset': 'acceptCharset',
  'http-equiv': 'httpEquiv',
  charset: 'charSet',
  datetime: 'dateTime',
  hreflang: 'hrefLang',

  // Form attributes
  formaction: 'formAction',
  formenctype: 'formEnctype',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  enctype: 'encType',

  // Other attributes that require camelCase conversion
  accesskey: 'accessKey',
  autocapitalize: 'autoCapitalize',
  referrerpolicy: 'referrerPolicy',
} as const;

/**
 * Converts framework-agnostic attributes to React props
 * Handles HTML attribute to React JSX attribute conversion and CSS properties
 */
export function toReactProps(
  attributes: Record<string, unknown>,
  elementType?: string,
): Record<string, unknown> {
  const { attributes: htmlAttributes, style } = splitAttributes(attributes, elementType);

  const reactProps = Object.entries(htmlAttributes).reduce<Record<string, unknown>>(
    (acc, [key, value]) => {
      const reactKey = HTML_TO_REACT_ATTRS[key.toLowerCase()] || key;
      // `class` and `className` both land on className
      if (reactKey === 'className' && acc.className) {
        return { ...acc, className: `${acc.className} ${value}` };
      }
      // React rejects `selected` on an option; `createSelectComponent` has already hoisted it
      if (reactKey === 'selected') return acc;
      // `hidden="until-found"` is a value rather than a presence flag, and React takes it as one
      if (reactKey === 'hidden' && value === 'until-found') {
        return { ...acc, hidden: value };
      }
      // React binds boolean attributes as properties, and a string like `autofocus=""` hydrates
      // as a mismatch against the boolean the DOM reports
      if (isBooleanAttribute(key)) return { ...acc, [reactKey]: isAttributeSet(value) };
      return { ...acc, [reactKey]: value };
    },
    {},
  );

  if (Object.keys(style).length === 0) return reactProps;
  return {
    ...reactProps,
    style: { ...((reactProps.style as Record<string, string>) || {}), ...style },
  };
}

/**
 * Creates a React component that renders an HTML element
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API
export function createHtmlComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T,
  config: HtmlComponentConfig = {},
): ElementRenderer {
  const Component: ElementRenderer = ({ children, attributes, element }) => {
    // Convert to React props and merge with config, passing element type for context
    const reactProps = toReactProps(attributes ?? {}, tag as string);
    const mergedProps = {
      ...reactProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    // We don't pass children to self-closing elements
    if (config.selfClosing) {
      return React.createElement(tag, mergedProps);
    }

    return React.createElement(tag, mergedProps, children);
  };

  Component.displayName = `HtmlComponent(${tag})`;
  return Component;
}

/** The values of the options marked `selected`, in document order, `optgroup` nesting included. */
const selectedOptionValues = (children: React.ReactNode): string[] =>
  React.Children.toArray(children).flatMap(child => {
    if (!React.isValidElement<ElementRendererProps>(child)) return [];
    const { attributes, text, children: nested } = child.props;
    if (attributes && isAttributeSet(attributes.selected ?? false)) {
      return [String(attributes.value ?? text ?? '')];
    }
    return selectedOptionValues(nested);
  });

/**
 * Creates a React component for select elements, which carry their initial
 * selection as `defaultValue` rather than `selected` on each option
 */
export function createSelectComponent(config: HtmlComponentConfig = {}): ElementRenderer {
  const Select = createHtmlComponent('select', config);

  const Component: ElementRenderer = props => {
    const selected = selectedOptionValues(props.children);
    if (selected.length === 0) return React.createElement(Select, props);

    // `config.attributes` wins in the rendered props, so it has to win here too
    const isMultiple = isAttributeSet(
      config.attributes?.multiple ?? props.attributes?.multiple ?? false,
    );
    const defaultValue = isMultiple ? selected : selected[0];
    return React.createElement(Select, {
      ...props,
      attributes: { ...props.attributes, defaultValue },
    });
  };

  Component.displayName = 'SelectComponent(select)';
  return Component;
}

/**
 * Creates a type-safe React component for link elements
 */
export function createLinkComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T = 'a' as T,
  config: HtmlComponentConfig = {},
): LinkElementRenderer {
  const Component: LinkElementRenderer = ({ children, attributes, element }) => {
    // Convert to React props and merge with config
    const reactProps = toReactProps(attributes ?? {}, tag as string);

    const linkProps = getLinkAttributes(element);

    const mergedProps = {
      ...reactProps,
      ...linkProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    return React.createElement(tag, mergedProps, children);
  };

  Component.displayName = `LinkComponent(${tag})`;
  return Component;
}

/**
 * Creates a type-safe React component for image elements
 */
export function createImageComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T = 'img' as T,
  config: HtmlComponentConfig = {},
): ImageElementRenderer {
  const Component: ImageElementRenderer = ({ children, attributes, element }) => {
    // Convert to React props and merge with config
    const reactProps = toReactProps(attributes ?? {}, tag as string);

    // Reads the preview token from context, which React.cache keeps per request.
    const imageProps = getImageAttributes(element);

    const mergedProps = {
      ...reactProps,
      ...imageProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    // Image elements are self-closing and cannot have children
    return React.createElement(tag, mergedProps);
  };

  Component.displayName = `ImageComponent(${tag})`;
  return Component;
}

/**
 * Creates a type-safe React component for table elements
 */
export function createTableComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T = 'table' as T,
  config: HtmlComponentConfig = {},
): TableElementRenderer {
  const Component: TableElementRenderer = ({ children, attributes, element }) => {
    // Convert to React props and merge with config
    const reactProps = toReactProps(attributes ?? {}, tag as string);

    const mergedProps = {
      ...reactProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    return React.createElement(tag, mergedProps, children);
  };

  Component.displayName = `TableComponent(${tag})`;
  return Component;
}

/**
 * Creates a type-safe React component for table cell elements
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API
export function createTableCellComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T,
  config: HtmlComponentConfig = {},
): TableCellElementRenderer {
  const Component: TableCellElementRenderer = ({ children, attributes, element }) => {
    // Convert to React props and merge with config
    const reactProps = toReactProps(attributes ?? {});

    const mergedProps = {
      ...reactProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    return React.createElement(tag, mergedProps, children);
  };

  Component.displayName = `TableCellComponent(${tag})`;
  return Component;
}

/**
 * Creates a React component that renders a text leaf with formatting
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API
export function createLeafComponent<T extends keyof JSX.IntrinsicElements>(
  tag: T,
  config: HtmlComponentConfig = {},
): LeafRenderer {
  const Component: LeafRenderer = ({ children, attributes }) => {
    // Convert to React props and merge with config
    const reactProps = toReactProps(attributes ?? {});
    const mergedProps = {
      ...reactProps,
      ...config.attributes,
      className:
        [reactProps.className, config.className].filter(Boolean).join(' ') || undefined,
    };

    return React.createElement(tag, mergedProps, children);
  };

  Component.displayName = `LeafComponent(${tag})`;
  return Component;
}

// Specialized components for specific element types
function createDefaultElement(
  type: string,
  { tag, config }: { tag: string; config?: HtmlComponentConfig },
): ElementRenderer {
  switch (type) {
    case 'link':
      return createLinkComponent('a', config) as ElementRenderer;
    case 'image':
      return createImageComponent('img', config) as ElementRenderer;
    case 'table':
      return createTableComponent('table', config) as ElementRenderer;
    case 'select':
      return createSelectComponent(config);
    case 'td':
    case 'th':
      return createTableCellComponent(type, config) as ElementRenderer;
    default:
      return createHtmlComponent(tag as keyof JSX.IntrinsicElements, config);
  }
}

/**
 * Generate complete element map from core defaults with type-safe specialized components
 */
export const generateDefaultElements = (): ElementMap =>
  Object.fromEntries(
    Object.entries(defaultElementTypeMap).map(([type, entry]) => [
      type,
      createDefaultElement(type, entry),
    ]),
  );

/**
 * Generate complete leaf map from core defaults
 */
export const generateDefaultLeafs = (): LeafMap =>
  Object.fromEntries(
    Object.entries(defaultMarkTypeMap).map(([mark, tag]) => [
      mark,
      createLeafComponent(tag as keyof JSX.IntrinsicElements),
    ]),
  );
