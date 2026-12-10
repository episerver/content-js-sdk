import type { HtmlComponentConfig } from './renderer.js';

/**
 * Default element type mapping
 */
export const defaultElementTypeMap: Record<
  string,
  { tag: string; config?: HtmlComponentConfig }
> = {
  // Blocks
  paragraph: { tag: 'p' },
  div: { tag: 'div' },
  'heading-one': { tag: 'h1' },
  'heading-two': { tag: 'h2' },
  'heading-three': { tag: 'h3' },
  'heading-four': { tag: 'h4' },
  'heading-five': { tag: 'h5' },
  'heading-six': { tag: 'h6' },

  // Lists
  'bulleted-list': { tag: 'ul' },
  'numbered-list': { tag: 'ol' },
  'list-item': { tag: 'li' },

  quote: { tag: 'blockquote' },

  // Code-related elements
  code: { tag: 'code' },
  pre: { tag: 'pre' },
  var: { tag: 'var' },
  samp: { tag: 'samp' },

  // Text-level semantics (inline)
  span: { tag: 'span' },
  mark: { tag: 'mark' },
  strong: { tag: 'strong' },
  em: { tag: 'em' },
  u: { tag: 'u' },
  s: { tag: 's' },
  i: { tag: 'i' },
  b: { tag: 'b' },
  small: { tag: 'small' },
  sub: { tag: 'sub' },
  sup: { tag: 'sup' },
  ins: { tag: 'ins' },
  del: { tag: 'del' },
  kbd: { tag: 'kbd' },
  abbr: { tag: 'abbr' },
  cite: { tag: 'cite' },
  dfn: { tag: 'dfn' },
  q: { tag: 'q' },
  data: { tag: 'data' },
  bdo: { tag: 'bdo' },
  bdi: { tag: 'bdi' },

  // Interactive elements
  link: { tag: 'a' },
  a: { tag: 'a' },
  button: { tag: 'button' },
  label: { tag: 'label' },

  // Media (when inline)
  image: { tag: 'img', config: { selfClosing: true } },
  img: { tag: 'img', config: { selfClosing: true } },
  canvas: { tag: 'canvas' },

  // Form elements
  input: { tag: 'input', config: { selfClosing: true } },
  select: { tag: 'select' },
  option: { tag: 'option' },
  textarea: { tag: 'textarea' },

  // Other inline elements
  br: { tag: 'br', config: { selfClosing: true } },
  wbr: { tag: 'wbr', config: { selfClosing: true } },

  // Table
  table: { tag: 'table' },
  thead: { tag: 'thead' },
  tbody: { tag: 'tbody' },
  tfoot: { tag: 'tfoot' },
  caption: { tag: 'caption' },
  tr: { tag: 'tr' },
  td: { tag: 'td' },
  th: { tag: 'th' },

  // Root wrapper
  richText: { tag: 'div', config: { className: 'cms:rich-text' } },
} as const;

/**
 * Default text mark mapping
 */
export const defaultMarkTypeMap: Record<string, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strikethrough: 's',
  code: 'code',
};
