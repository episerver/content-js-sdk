import { test } from 'vitest';
import { contentType } from '../index.js';

const base = { key: 'Hero', displayName: 'Hero', baseType: '_component' } as const;

test('a complete label set is accepted', () => {
  contentType({
    ...base,
    annotations: {
      instructions: 'Use at the top of a landing page.',
      labels: {
        role: 'hero',
        intent: ['introduce', 'convert'],
        contentType: ['heading', 'image'],
      },
    },
  });
  contentType({ ...base, annotations: { instructions: 'Only instructions.' } });
  contentType({
    ...base,
    annotations: { labels: { role: 'block', intent: ['any'], contentType: ['none'] } },
  });
});

test('typos and bad shapes fail at compile time', () => {
  contentType({
    ...base,
    annotations: {
      labels: {
        // @ts-expect-error - not a role label
        role: 'heroo',
        intent: ['introduce'],
        contentType: ['heading'],
      },
    },
  });
  contentType({
    ...base,
    annotations: {
      labels: {
        role: 'hero',
        // @ts-expect-error - at most two intent labels
        intent: ['introduce', 'explain', 'prove'],
        contentType: ['heading'],
      },
    },
  });
  contentType({
    ...base,
    annotations: {
      labels: {
        role: 'hero',
        intent: ['introduce'],
        // @ts-expect-error - 'none' cannot be combined with another label
        contentType: ['none', 'image'],
      },
    },
  });
  contentType({
    ...base,
    annotations: {
      // @ts-expect-error - the intent axis is required
      labels: { role: 'hero', contentType: ['heading'] },
    },
  });
});
