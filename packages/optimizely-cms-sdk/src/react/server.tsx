import type { ReactNode } from 'react';
import React from 'react';
import type { JSX } from 'react';
import type { ComponentResolverOrObject } from '../render/componentRegistry.js';
import {
  hasComponentRegistry,
  initComponentRegistry,
  initForms as initFormsCore,
} from '../core/render/registry.js';
import {
  resolveContentComponent,
  type OptimizelyContent,
} from '../core/render/resolve.js';
import {
  planComposition,
  planGridSection,
  isWrappedComponent,
  getStructureContainer,
  type GridRenderItem,
} from '../core/render/plan.js';
import type { FormHandlers, ComponentType } from './forms/setup.js';
import type {
  ExperienceStructureNode,
  ExperienceNode,
  ExperienceComponentNode,
  DisplaySettingsType,
} from '../infer.js';
import { isBaseType } from '../util/baseTypeUtil.js';
import { isDev } from '../util/environment.js';
import { OptimizelyReactError } from './error.js';
import { withComponentRenderSpan } from '../telemetry/spans.js';
import { SemanticAttributes } from '../telemetry/index.js';
import { toEditableRoot } from './editableRoot.js';
export { withEditableRoot } from './editableRoot.js';
import { getContentType } from '../model/contentTypeRegistry.js';
import {
  getDisplayTemplate,
  getDisplayTemplateTag,
} from '../model/displayTemplateRegistry.js';
import { isContentType } from '../model/index.js';
import { parseDisplaySettings } from '../model/displayTemplates.js';
import { generateMockContent, type MockData } from '../render/mockContent.js';
import { mockOf } from '../render/withMock.js';
import { resolveComponent } from '../core/render/registry.js';
import { PREVIEW_ELEMENT_ID } from '../core/preview/protocol.js';
import { PreviewReporter } from './client.js';
import { FormRulesProvider } from './forms/FormRulesContext.js';
import { FormSubmissionProvider } from './forms/FormSubmissionProvider.js';
import { FormValidationProvider } from './forms/FormValidationContext.js';
import { setContext } from '../context/config.js';
import { withAppContext } from './context/contextWrapper.js';
export { withAppContext } from './context/contextWrapper.js';
export {
  getContext,
  setContext,
  getContextData,
  setContextData,
  configureAdapter,
  getAdapter,
} from '../context/config.js';
export { ReactContextAdapter } from './context/reactContextAdapter.js';
import { getPreviewUtils } from '../core/preview/attributes.js';
export { getPreviewUtils };
export type { ContextAdapter, ContextData } from '../context/baseContext.js';

/**
 * Initializes form content types and components in one call.
 * Automatically registers all Optimizely Forms content types and their React components.
 *
 * @param handlers Form component handlers mapped by display name
 *
 * @example
 * ```ts
 * initForms({
 *   container: FormContainerComponent,
 *   textbox: TextboxComponent,
 *   textarea: TextareaComponent,
 *   // ... other form element components
 * });
 * ```
 */
export const initForms: (handlers: FormHandlers) => void = initFormsCore;

type InitOptions = {
  resolver: ComponentResolverOrObject<ComponentType>;
};

/**
 * Initializes the React component registry
 *
 * @param options Initialization options.
 * @param options.resolver Either a ComponentResolver function for dynamic resolution,
 * or a ComponentMap object for static mappings between content types and components
 *
 *
 * @example
 * Using a static component map:
 *
 * ```ts
 * initReactComponentRegistry({
 *   resolver: {
 *     'ButtonContentType': ButtonComponent,
 *     // You can define tags using the `ContentType:Tag` syntax:
 *     'ButtonContentType:ChristmasTag': ChristmasButtonComponent,
 *     'CardContentType': {
 *       default: DefaultCardComponent,
 *       tags: { ChristmasTag: ChristmasCardComponent }
 *     }
 *   }
 * });
 * ```
 *
 * @example
 * Using a dynamic resolver function:
 *
 * ```ts
 * initReactComponentRegistry({
 *   resolver: (contentType, options) => {
 *     if (contentType === 'Button') {
 *       return options?.tag === 'primary' ? PrimaryButton : DefaultButton;
 *     }
 *     return undefined;
 *   }
 * });
 * ```
 */
export function initReactComponentRegistry(options: InitOptions): void {
  initComponentRegistry(options);
}

/** @internal Shared with the preview entry point, not part of the public API. */
export const FallbackComponent = ({ children }: { children: ReactNode }): JSX.Element | null =>
  isDev() ?
    <div
      style={{
        color: 'black',
        margin: '1rem',
        padding: '1rem',
        border: '1px solid',
        borderRadius: '8px',
        backgroundColor: 'white',
      }}
    >
      {children}
    </div>
  : null;

/** Props for the {@linkcode OptimizelyComponent} component */
type OptimizelyComponentProps = {
  /** Data read from the CMS */
  content: OptimizelyContent;

  displaySettings?: Record<string, string | boolean>;

  /** Manual tag override for component lookup */
  tag?: string;
};

/** Renders CMS content with the component registered for its content type. */
export async function OptimizelyComponent({
  content,
  displaySettings,
  tag,
  ...props
}: OptimizelyComponentProps): Promise<JSX.Element | null> {
  if (!content) {
    throw new OptimizelyReactError(
      'OptimizelyComponent requires a valid content prop. Received null or undefined.',
    );
  }

  // A forms-only application is legitimate, so either registry will do.
  if (!hasComponentRegistry()) {
    throw new OptimizelyReactError(
      'The component registry is not initialized. Call `initReactComponentRegistry` in the application entry point.',
    );
  }

  const resolved = resolveContentComponent<ComponentType>(content, { tag, props });

  return withComponentRenderSpan(
    'react',
    content.__typename,
    !!resolved.tag,
    !!displaySettings,
    async span => {
      const { component: Component, typename, contentProps, componentProps } = resolved;

      if (!Component) {
        span.setAttribute(SemanticAttributes.OPTI_COMPONENT_FOUND, false);

        // Graph answers with a base type (`_Content`, `_Component`, …) when the item's
        // own type is missing from its schema. Naming the base type helps nobody, so
        // say nothing — an application wanting to render something can register a
        // component for it, which is resolved above like any other.
        const fallback =
          isBaseType(typename ?? '') ? null : (
            <FallbackComponent>
              No component found for content type <b>{typename}</b>
            </FallbackComponent>
          );

        // Keep the editor marker so the node can still be selected.
        return resolved.previewAttrs ?
            <div {...resolved.previewAttrs}>{fallback}</div>
          : fallback;
      }

      span.setAttribute(SemanticAttributes.OPTI_COMPONENT_FOUND, true);

      const props = { content: contentProps, displaySettings, ...componentProps };
      const { previewAttrs } = resolved;

      if (previewAttrs) {
        const Editable = toEditableRoot(Component);

        if (Editable) return <Editable {...props} previewAttrs={previewAttrs} />;

        // Client and class components can't be called directly: keep the wrapper div.
        return (
          <div {...previewAttrs}>
            <Component {...props} />
          </div>
        );
      }

      return <Component {...props} />;
    },
  );
}

export type StructureContainerProps = {
  node: ExperienceStructureNode;
  children: React.ReactNode;
  index?: number;
  displaySettings?: Record<string, string | boolean>;
};
export type ComponentContainerProps = {
  node: ExperienceComponentNode;
  children: React.ReactNode;
  displaySettings?: Record<string, string | boolean>;
};
export type StructureContainer = (props: StructureContainerProps) => JSX.Element;
export type ComponentContainer = (props: ComponentContainerProps) => JSX.Element;

/**
 * Default wrapper for components: the full-width block, plus the preview attributes
 * handed to `OptimizelyComponent`, which puts them on the component's root element.
 * */
function DefaultComponentWrapper({
  children,
  node,
  displaySettings,
}: ComponentContainerProps) {
  const { pa } = getPreviewUtils(node);

  const child =
    React.isValidElement<Record<string, unknown>>(children) ?
      React.cloneElement(children, { ...pa(node), displaySettings })
    : children;

  return <div style={{ width: '100%', display: 'block' }}>{child}</div>;
}

/** Renders the nodes of a visual builder composition. */
export const OptimizelyComposition = ({
  nodes,
  ComponentWrapper,
}: {
  nodes: ExperienceNode[];
  ComponentWrapper?: ComponentContainer;
}): JSX.Element[] =>
  planComposition(nodes).map(item => {
    if (item.kind === 'unknown') {
      // TODO: Error handling
      return <div>???</div>;
    }

    if (isWrappedComponent(item)) {
      const Wrapper = ComponentWrapper ?? DefaultComponentWrapper;

      return (
        <Wrapper
          node={item.node as ExperienceComponentNode}
          key={item.key}
          displaySettings={item.displaySettings}
        >
          <OptimizelyComponent
            content={item.content}
            displaySettings={item.displaySettings}
          />
        </Wrapper>
      );
    }

    return (
      <OptimizelyComponent
        key={item.key}
        content={item.content}
        displaySettings={item.displaySettings}
        {...item.previewAttrs}
      />
    );
  });

function FallbackRow({ node, children }: StructureContainerProps) {
  const { pa } = getPreviewUtils(node);
  return (
    <div style={{ display: 'flex', gap: '1rem' }} {...pa(node)}>
      {children}
    </div>
  );
}

function FallbackColumn({ node, children }: StructureContainerProps) {
  const { pa } = getPreviewUtils(node);
  return (
    <div style={{ flex: '1' }} {...pa(node)}>
      {children}
    </div>
  );
}

type OptimizelyGridSectionProps = {
  nodes: ExperienceNode[];
  row?: StructureContainer;
  column?: StructureContainer;
  ComponentWrapper?: ComponentContainer;
  displaySettings?: DisplaySettingsType[];
};

const fallbacks: Record<string, StructureContainer> = {
  row: FallbackRow,
  column: FallbackColumn,
};

/** Renders the rows and columns of a grid section, with fallback containers for both. */
export function OptimizelyGridSection({
  nodes,
  row,
  column,
  ComponentWrapper,
}: OptimizelyGridSectionProps): React.ReactNode[] {
  const locallyDefined: Record<string, StructureContainer | undefined> = {
    row,
    column,
  };

  const renderItems = (
    items: Array<GridRenderItem<StructureContainer>>,
  ): React.ReactNode[] =>
    items.map(item => {
      if (item.kind === 'component') {
        const component = (
          <OptimizelyComponent
            content={item.content}
            displaySettings={item.displaySettings}
            {...(ComponentWrapper ? {} : item.previewAttrs)}
          />
        );

        // we can only pass key, ref to fragments to avoid React warnings, so if there's a wrapper component, use that, otherwise render the component directly without a wrapper
        if (ComponentWrapper) {
          return (
            <ComponentWrapper
              key={item.key}
              node={item.node as ExperienceComponentNode}
              displaySettings={item.displaySettings}
            >
              {component}
            </ComponentWrapper>
          );
        }

        return <React.Fragment key={item.key}>{component}</React.Fragment>;
      }

      const Component = getStructureContainer(item, {
        overrides: locallyDefined,
        fallbacks,
      });

      const childNodes = renderItems(item.children);

      // Structure nodes other than rows and columns (form steps, for example) have no
      // container to render into. A fragment accepts only `key`, `ref` and `children`,
      // so the node props have to be dropped rather than spread onto it.
      if (!Component) {
        return <React.Fragment key={item.key}>{childNodes}</React.Fragment>;
      }

      return (
        <Component
          node={item.node as ExperienceStructureNode}
          index={item.index}
          key={item.key}
          displaySettings={item.displaySettings}
        >
          {/* A single child, so containers using `Children.only`/`cloneElement` keep working */}
          <>{childNodes}</>
        </Component>
      );
    });

  return renderItems(planGridSection<StructureContainer>(nodes));
}
