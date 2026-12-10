/**
 * CSS properties that should be moved to the style object
 * These are properties that are primarily CSS styling properties and not valid HTML attributes
 */
export const CSS_PROPERTIES = new Set([
  // Layout & Sizing (excluding width/height which can be HTML attributes)
  'min-width',
  'max-width',
  'min-height',
  'max-height',

  // Spacing
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',

  // Typography
  'font',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-decoration',
  'text-transform',
  'text-indent',
  'text-shadow',
  'vertical-align',

  // Colors & Backgrounds
  'color',
  'background',
  'background-color',
  'background-image',
  'background-repeat',
  'background-position',
  'background-size',
  'background-attachment',
  'background-clip',
  'background-origin',

  // Borders (CSS-specific border properties, including 'border' for general use)
  'border',
  'border-width',
  'border-style',
  'border-color',
  'border-radius',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',

  // Outline
  'outline',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',

  // Positioning
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'z-index',
  'float',
  'clear',

  // Display & Visibility
  'display',
  'visibility',
  'opacity',
  'overflow',
  'overflow-x',
  'overflow-y',
  'clip',
  'clip-path',

  // Flexbox
  'flex',
  'flex-direction',
  'flex-wrap',
  'flex-flow',
  'justify-content',
  'align-items',
  'align-content',
  'align-self',
  'flex-grow',
  'flex-shrink',
  'flex-basis',

  // Grid
  'grid',
  'grid-template',
  'grid-template-rows',
  'grid-template-columns',
  'grid-template-areas',
  'grid-area',
  'grid-row',
  'grid-column',
  'grid-gap',
  'gap',
  'row-gap',
  'column-gap',

  // Text Layout
  'white-space',
  'word-wrap',
  'word-break',
  'overflow-wrap',
  'hyphens',
  'text-overflow',
  'direction',
  'unicode-bidi',
  'writing-mode',

  // Visual Effects
  'box-shadow',
  'text-shadow',
  'filter',
  'backdrop-filter',
  'transform',
  'transform-origin',
  'perspective',
  'perspective-origin',

  // Animation & Transitions
  'transition',
  'transition-property',
  'transition-duration',
  'transition-timing-function',
  'transition-delay',
  'animation',
  'animation-name',
  'animation-duration',
  'animation-timing-function',
  'animation-delay',
  'animation-iteration-count',
  'animation-direction',
  'animation-fill-mode',
  'animation-play-state',

  // Interaction
  'cursor',
  'pointer-events',
  'user-select',
  'resize',
  'scroll-behavior',

  // Tables (CSS-specific table properties, excluding cellpadding/cellspacing which are HTML attributes)
  'table-layout',
  'border-collapse',
  'border-spacing',
  'caption-side',
  'empty-cells',

  // Lists
  'list-style',
  'list-style-type',
  'list-style-position',
  'list-style-image',

  // Modern CSS
  'aspect-ratio',
  'object-fit',
  'object-position',
  'overscroll-behavior',
  'scroll-snap-type',
  'scroll-snap-align',
  'scroll-margin',
  'scroll-padding',

  // Content & Counters
  'content',
  'quotes',
  'counter-reset',
  'counter-increment',
]);
