import { describe, it, expect, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

import { initReactComponentRegistry, OptimizelyComposition } from '../server.js';
import type { ExperienceNode } from '../../infer.js';
import { renderServer } from './renderServer.js';

const HeroSection = ({
  content,
}: {
  content: { heading?: string; key?: string; nodes?: unknown[] };
}) => (
  <div data-testid='section'>
    {content.heading}|{content.key}|{content.nodes?.length ?? 0}
  </div>
);

beforeEach(() => {
  initReactComponentRegistry({ resolver: { HeroSection } });
});

describe('Section nodes', () => {
  it('exposes the section properties directly on `content`', async () => {
    const node: ExperienceNode = {
      __typename: 'CompositionStructureNode',
      key: 'section-1',
      type: 'HeroSection',
      nodeType: 'section',
      layoutType: null,
      displayName: 'Hero',
      displayTemplateKey: null,
      displaySettings: null,
      component: { __typename: 'HeroSection', heading: 'Welcome' },
      nodes: [],
    };

    const { getByTestId } = await renderServer(<OptimizelyComposition nodes={[node]} />);

    // properties are flat (`content.heading`), node fields are preserved
    expect(getByTestId('section')).toHaveTextContent('Welcome|section-1|0');
  });
});
