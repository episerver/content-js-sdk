/**
 * Maps the friendly handler names an application passes to `initForms` onto the
 * Optimizely Forms content type keys the registry is keyed by.
 *
 * @module
 */

/** A component, or a default plus tagged variants, as the registry accepts them. */
export type FormComponentEntry<TComponent> =
  | TComponent
  | {
      default?: TComponent;
      tags: Record<string, TComponent>;
    };

type FormHandlerKey =
  | 'container'
  | 'textbox'
  | 'textarea'
  | 'number'
  | 'range'
  | 'url'
  | 'choice'
  | 'selection'
  | 'submit'
  | 'reset';

export type FormHandlers<TComponent> = Partial<
  Record<FormHandlerKey, FormComponentEntry<TComponent>>
>;

export const FORM_HANDLER_TO_CONTENT_TYPE: Record<FormHandlerKey, string> = {
  container: 'OptiFormsContainerData',
  textbox: 'OptiFormsTextboxElement',
  textarea: 'OptiFormsTextareaElement',
  number: 'OptiFormsNumberElement',
  range: 'OptiFormsRangeElement',
  url: 'OptiFormsUrlElement',
  choice: 'OptiFormsChoiceElement',
  selection: 'OptiFormsSelectionElement',
  submit: 'OptiFormsSubmitElement',
  reset: 'OptiFormsResetElement',
};

/** Re-keys the handlers an application passes to `initForms` by Forms content type key */
export const mapFormHandlersToContentTypes = <TComponent>(
  handlers: FormHandlers<TComponent>,
): Record<string, FormComponentEntry<TComponent>> =>
  Object.fromEntries(
    Object.entries(handlers)
      .filter((entry): entry is [string, FormComponentEntry<TComponent>] =>
        Boolean(entry[1]),
      )
      .map(([handlerKey, component]) => [
        FORM_HANDLER_TO_CONTENT_TYPE[handlerKey as FormHandlerKey],
        component,
      ]),
  );
