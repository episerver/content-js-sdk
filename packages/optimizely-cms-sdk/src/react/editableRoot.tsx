import type { ReactNode } from 'react';
import React from 'react';

type PreviewAttrs = Record<string, unknown>;

type EditableRootComponent<TProps> = {
  (props: TProps & { previewAttrs?: PreviewAttrs }): ReactNode | Promise<ReactNode>;
  hasEditableRoot: boolean;
  displayName: string;
};

type PlainComponent = (props: {
  previewAttrs?: PreviewAttrs;
  [key: string]: unknown;
}) => ReactNode | Promise<ReactNode>;

type ComponentFlags = {
  $$typeof?: unknown;
  prototype?: { isReactComponent?: unknown };
  hasEditableRoot?: boolean;
};

/**
 * Puts the editor's preview attributes on a component's root element, so no extra
 * wrapper `div` is added in edit mode. `OptimizelyComponent` does this for every plain
 * function component already; use this only to apply it explicitly.
 *
 * A root that is not a single DOM element, or that already has a different value
 * for one of the attributes, still gets the wrapper `div`.
 */
export function withEditableRoot<TProps extends object>(
  Component: (props: TProps) => ReactNode | Promise<ReactNode>,
): EditableRootComponent<TProps> {
  function WithEditableRoot({
    previewAttrs,
    ...props
  }: TProps & { previewAttrs?: PreviewAttrs }) {
    const apply = (out: ReactNode): ReactNode => {
      if (!previewAttrs) return out;
      const root =
        (
          React.isValidElement<Record<string, unknown>>(out) &&
          typeof out.type === 'string'
        ) ?
          out
        : null;
      const hasConflict =
        root !== null &&
        Object.entries(previewAttrs).some(
          ([key, value]) => key in root.props && root.props[key] !== value,
        );
      return root && !hasConflict ?
          React.cloneElement(root, previewAttrs)
        : <div {...previewAttrs}>{out}</div>;
    };
    const applyLater = async (pending: Promise<ReactNode>): Promise<ReactNode> =>
      apply(await pending);

    const out = Component(props as unknown as TProps);
    return out instanceof Promise ? applyLater(out) : apply(out);
  }
  WithEditableRoot.hasEditableRoot = true;
  // Keeps React devtools and stack traces readable: `withEditableRoot(BlankSection)`.
  WithEditableRoot.displayName = `withEditableRoot(${(Component as { displayName?: string }).displayName ?? Component.name ?? 'Component'})`;
  return WithEditableRoot;
}

// One wrapped component per original, so React sees a stable type between renders.
const editableRoots = new WeakMap<PlainComponent, PlainComponent>();

function editableRoot(Component: PlainComponent): PlainComponent {
  const cached = editableRoots.get(Component);
  if (cached) return cached;

  const wrapped = withEditableRoot(Component);
  editableRoots.set(Component, wrapped);
  return wrapped;
}

/** The editable-root version of a plain function component; `undefined` for client and class components. */
export function toEditableRoot(Component: unknown): PlainComponent | undefined {
  if (typeof Component !== 'function') return undefined;

  // Client references are proxies that throw on unknown property reads, so check them first.
  const flags: ComponentFlags = Component;
  if (flags.$$typeof || flags.prototype?.isReactComponent) return undefined;

  const plain = Component as PlainComponent;
  return flags.hasEditableRoot ? plain : editableRoot(plain);
}
