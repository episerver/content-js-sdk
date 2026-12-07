import { beforeEach, describe, expect, test } from 'vitest';
import React from 'react';
import '@testing-library/jest-dom/vitest';

import {
  initReactComponentRegistry,
  withEditableRoot,
  OptimizelyComposition,
  type ComponentContainerProps,
} from '../server.js';
import type { ExperienceNode } from '../../infer.js';
import { renderServer } from './renderServer.js';

const editContext = { edit: true, preview_token: 'token' };

const componentNode = (
  key: string,
  extra: Record<string, unknown> = {},
): ExperienceNode =>
  ({
    __typename: 'CompositionComponentNode',
    key,
    type: 'Card',
    nodeType: 'component',
    layoutType: null,
    displayName: 'Card',
    displayTemplateKey: null,
    displaySettings: [{ key: 'size', value: 'large' }],
    component: { __typename: 'Card', title: key },
    ...extra,
  }) as ExperienceNode;

function CardView({
  content,
  displaySettings,
}: {
  content: { title: string };
  displaySettings?: object;
}) {
  return (
    <p data-testid='card' data-settings={JSON.stringify(displaySettings ?? null)}>
      {content.title}
    </p>
  );
}
const Card = withEditableRoot(CardView);

beforeEach(() => initReactComponentRegistry({ resolver: { Card } }));

describe('OptimizelyComposition', () => {
  test('renders a placeholder for a node with no content type', async () => {
    const unknownNode: ExperienceNode = {
      __typename: 'CompositionStructureNode',
      key: 'unknown-1',
      type: null,
      nodeType: 'section',
      layoutType: null,
      displayName: 'Unknown',
      displayTemplateKey: null,
      displaySettings: null,
    };

    const { container } = await renderServer(
      <OptimizelyComposition nodes={[unknownNode]} />,
    );

    expect(container).toHaveTextContent('???');
  });

  test('renders a component node with its display settings', async () => {
    const { getByTestId } = await renderServer(
      <OptimizelyComposition nodes={[componentNode('card-1')]} />,
    );
    const card = getByTestId('card');

    expect(card).toHaveTextContent('card-1');
    expect(card).toHaveAttribute('data-settings', '{"size":"large"}');
    expect(card.parentElement).toHaveStyle({ width: '100%', display: 'block' });
    expect(card).not.toHaveAttribute('data-epi-block-id');
  });

  test('puts the editor marker on the component own element in edit mode', async () => {
    const node = componentNode('card-1', { __context: editContext });

    const { getByTestId } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    const card = getByTestId('card');

    expect(card).toHaveAttribute('data-epi-block-id', 'card-1');
    expect(card.parentElement).not.toHaveAttribute('data-epi-block-id');
  });

  test('puts the marker on a plain component root without any opt-in', async () => {
    const Plain = ({ content }: { content: { title: string } }) => (
      <p data-testid='card'>{content.title}</p>
    );
    initReactComponentRegistry({ resolver: { Card: Plain } });
    const node = componentNode('card-1', { __context: editContext });

    const { container, getByTestId } = await renderServer(
      <OptimizelyComposition nodes={[node]} />,
    );

    expect(getByTestId('card')).toHaveAttribute('data-epi-block-id', 'card-1');
    expect(container.querySelectorAll('[data-epi-block-id]')).toHaveLength(1);
  });

  test('puts the marker on an async component root', async () => {
    const Async = async ({ content }: { content: { title: string } }) => (
      <p data-testid='card'>{content.title}</p>
    );
    initReactComponentRegistry({ resolver: { Card: Async } });
    const node = componentNode('card-1', { __context: editContext });

    const { getByTestId } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    expect(getByTestId('card')).toHaveAttribute('data-epi-block-id', 'card-1');
  });

  test('wraps a class component, which cannot be called directly', async () => {
    class ClassCard extends React.Component<{ content: { title: string } }> {
      render() {
        return <p data-testid='card'>{this.props.content.title}</p>;
      }
    }
    initReactComponentRegistry({ resolver: { Card: ClassCard as never } });
    const node = componentNode('card-1', { __context: editContext });

    const { getByTestId } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    expect(getByTestId('card')).not.toHaveAttribute('data-epi-block-id');
    expect(getByTestId('card').parentElement).toHaveAttribute(
      'data-epi-block-id',
      'card-1',
    );
  });

  test('wraps a fragment root and a root with a conflicting attribute', async () => {
    const node = componentNode('card-1', { __context: editContext });
    const Fragmented = withEditableRoot(() => (
      <>
        <p data-testid='a' />
        <p data-testid='b' />
      </>
    ));
    const Conflicting = withEditableRoot(() => (
      <p data-testid='card' data-epi-block-id='other' />
    ));

    initReactComponentRegistry({ resolver: { Card: Fragmented } });
    const first = await renderServer(<OptimizelyComposition nodes={[node]} />);
    expect(first.getByTestId('a').parentElement).toHaveAttribute(
      'data-epi-block-id',
      'card-1',
    );
    first.unmount();

    initReactComponentRegistry({ resolver: { Card: Conflicting } });
    const second = await renderServer(<OptimizelyComposition nodes={[node]} />);
    expect(second.getByTestId('card')).toHaveAttribute('data-epi-block-id', 'other');
    expect(second.getByTestId('card').parentElement).toHaveAttribute(
      'data-epi-block-id',
      'card-1',
    );
  });

  test('wraps a client reference without reading other properties from it', async () => {
    const clientRef = new Proxy(
      ({ content }: { content: { title: string } }) => (
        <p data-testid='card'>{content.title}</p>
      ),
      {
        get(target, key) {
          if (key === '$$typeof') return Symbol.for('react.client.reference');
          if (key === 'hasEditableRoot') throw new Error('client reference read');
          return Reflect.get(target, key);
        },
      },
    );
    initReactComponentRegistry({ resolver: { Card: clientRef as never } });
    const node = componentNode('card-1', { __context: editContext });

    const { getByTestId } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    expect(getByTestId('card').parentElement).toHaveAttribute(
      'data-epi-block-id',
      'card-1',
    );
  });

  test('keeps the editor marker for a node with no registered component', async () => {
    initReactComponentRegistry({ resolver: {} });
    const node = componentNode('card-1', { __context: editContext });

    const { container } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    expect(container.querySelector('[data-epi-block-id="card-1"]')).not.toBeNull();
  });

  test('names the wrapped component after the original', () => {
    function Named() {
      return <p />;
    }

    expect(withEditableRoot(Named).displayName).toBe('withEditableRoot(Named)');
  });

  test('uses a custom ComponentWrapper with the node and display settings', async () => {
    const Wrapper = ({ node, displaySettings, children }: ComponentContainerProps) => (
      <article
        data-testid='wrapper'
        data-node={node.key}
        data-settings={JSON.stringify(displaySettings)}
      >
        {children}
      </article>
    );

    const { getByTestId } = await renderServer(
      <OptimizelyComposition
        nodes={[componentNode('card-1')]}
        ComponentWrapper={Wrapper}
      />,
    );

    expect(getByTestId('wrapper')).toHaveAttribute('data-node', 'card-1');
    expect(getByTestId('wrapper')).toHaveAttribute('data-settings', '{"size":"large"}');
    expect(getByTestId('wrapper')).toContainElement(getByTestId('card'));
  });

  test('renders every node in order', async () => {
    const { getAllByTestId } = await renderServer(
      <OptimizelyComposition nodes={[componentNode('first'), componentNode('second')]} />,
    );

    expect(getAllByTestId('card').map(it => it.textContent)).toEqual(['first', 'second']);
  });

  test('renders nothing for no nodes', async () => {
    const { container } = await renderServer(<OptimizelyComposition nodes={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
