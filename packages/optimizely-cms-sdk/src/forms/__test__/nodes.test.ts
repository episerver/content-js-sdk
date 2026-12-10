import { describe, expect, test } from 'vitest';
import { isFormButtonNode, partitionFormNodes } from '../nodes.js';
import type { ExperienceNode } from '../../infer.js';

const base = {
  __typename: 'CompositionStructureNode',
  type: null,
  layoutType: null,
  displayName: '',
  displayTemplateKey: null,
  displaySettings: null,
};

const row = (key: string, nodes: ExperienceNode[]): ExperienceNode =>
  ({ ...base, key, nodeType: 'row', nodes }) as ExperienceNode;

const component = (key: string, typename: string): ExperienceNode =>
  ({
    ...base,
    __typename: 'CompositionComponentNode',
    key,
    nodeType: 'component',
    component: { __typename: typename },
  }) as ExperienceNode;

const keysOf = (nodes: ExperienceNode[]) => nodes.map(n => n.key);

describe('isFormButtonNode', () => {
  test('matches a submit element wrapped in a component node', () => {
    expect(isFormButtonNode(component('b', 'OptiFormsSubmitElement'))).toBe(true);
  });

  test('ignores other elements and structure nodes', () => {
    expect(isFormButtonNode(component('t', 'OptiFormsTextboxElement'))).toBe(false);
    expect(isFormButtonNode(row('r', []))).toBe(false);
  });

  // The node's own __typename is CompositionComponentNode, never the content type,
  // so reading it off the node instead of its component matches nothing at all.
  test('does not look at the node typename', () => {
    const node = {
      ...base,
      key: 'x',
      nodeType: 'component',
      __typename: 'OptiFormsSubmitElement',
      component: { __typename: 'OptiFormsTextboxElement' },
    } as ExperienceNode;

    expect(isFormButtonNode(node)).toBe(false);
  });
});

describe('partitionFormNodes', () => {
  test('lifts buttons out of nested rows, keeping author order', () => {
    const tree = [
      row('r1', [component('name', 'OptiFormsTextboxElement')]),
      row('r2', [component('prev', 'OptiFormsSubmitElement')]),
      row('r3', [component('submit', 'OptiFormsSubmitElement')]),
    ];

    const { content, buttons } = partitionFormNodes(tree);

    expect(keysOf(buttons)).toEqual(['prev', 'submit']);
    expect(keysOf(content)).toEqual(['r1']);
  });

  test('keeps fields that share a row with a button', () => {
    const tree = [
      row('r1', [
        component('email', 'OptiFormsTextboxElement'),
        component('submit', 'OptiFormsSubmitElement'),
      ]),
    ];

    const { content, buttons } = partitionFormNodes(tree);

    expect(keysOf(buttons)).toEqual(['submit']);
    expect(keysOf(content)).toEqual(['r1']);
    expect(keysOf((content[0] as { nodes: ExperienceNode[] }).nodes)).toEqual(['email']);
  });

  test('does not mutate the nodes it is given', () => {
    const tree = [
      row('r1', [
        component('email', 'OptiFormsTextboxElement'),
        component('submit', 'OptiFormsSubmitElement'),
      ]),
    ];

    partitionFormNodes(tree);

    expect(keysOf((tree[0] as { nodes: ExperienceNode[] }).nodes)).toEqual([
      'email',
      'submit',
    ]);
  });

  test('finds buttons nested several levels down', () => {
    const tree = [
      row('r1', [row('c1', [component('submit', 'OptiFormsSubmitElement')])]),
    ];

    const { content, buttons } = partitionFormNodes(tree);

    expect(keysOf(buttons)).toEqual(['submit']);
    // The row and column held nothing else, so they would render as empty gaps.
    expect(content).toEqual([]);
  });

  test('leaves a form with no buttons untouched', () => {
    const tree = [row('r1', [component('name', 'OptiFormsTextboxElement')])];

    const { content, buttons } = partitionFormNodes(tree);

    expect(buttons).toEqual([]);
    expect(content).toEqual(tree);
  });

  test('returns nothing for an empty composition', () => {
    expect(partitionFormNodes([])).toEqual({ content: [], buttons: [] });
  });

  test('keeps a node whose children are not an array as content', () => {
    const node = {
      ...base,
      key: 'r1',
      nodeType: 'row',
      nodes: null,
    } as unknown as ExperienceNode;

    expect(partitionFormNodes([node])).toEqual({ content: [node], buttons: [] });
  });

  test('keeps a component node without a component as content', () => {
    const node = {
      ...component('empty', 'x'),
      component: null,
    } as unknown as ExperienceNode;

    expect(isFormButtonNode(node)).toBe(false);
    expect(partitionFormNodes([node])).toEqual({ content: [node], buttons: [] });
  });
});
