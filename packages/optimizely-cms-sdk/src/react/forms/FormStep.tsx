'use client';

import type { JSX, ReactNode } from 'react';
import { createContext, useContext } from 'react';
import { useFormSteps } from './FormWrapper.js';
import { getPreviewUtils } from '../../core/preview/attributes.js';
import type { PreviewContext } from '../../infer.js';

/**
 * The step a field belongs to, or `undefined` for fields outside any step.
 * Fields read this so that advancing a step only validates that step.
 */
const FormStepIndexContext = createContext<number | undefined>(undefined);

/** Returns the index of the enclosing step, or `undefined` outside a step. */
export const useFormStepIndex = (): number | undefined =>
  useContext(FormStepIndexContext);

type FormStepProps = {
  index: number;
  /**
   * The composition node this step renders.
   *
   * Optional, but pass it in edit mode so the CMS editor can highlight this step.
   */
  node?: {
    key: string;
    __context?: PreviewContext;
  };
  children: ReactNode;
};

/**
 * Renders one step of a multi-step form. Only the active step is visible.
 *
 * Inactive steps stay mounted behind `display: none` so that values already
 * entered survive stepping backwards and forwards, and so that submitting
 * validates every field rather than only the ones on screen.
 */
export function FormStep({ index, node, children }: FormStepProps): JSX.Element {
  const { currentStepIndex } = useFormSteps();
  const { pa } = getPreviewUtils(node ?? {});

  const isActive = currentStepIndex === index;

  return (
    <FormStepIndexContext.Provider value={index}>
      <fieldset
        style={{
          display: isActive ? 'block' : 'none',
          border: 'none',
          padding: 0,
          margin: 0,
          minInlineSize: 'auto',
        }}
        {...(node ? pa(node) : {})}
      >
        {children}
      </fieldset>
    </FormStepIndexContext.Provider>
  );
}
