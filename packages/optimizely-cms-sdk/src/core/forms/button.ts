/**
 * What a form button does, and the attributes that follow from it.
 *
 * @module
 */

import type { FormButtonRole } from '../../forms/buttonRole.js';

type FormButtonProps = {
  type: 'submit' | 'reset' | 'button';
  disabled: boolean;
  title: string;
};

/** The attributes that belong on the `<button>`, minus the click handler. */
export const buildButtonProps = (
  role: FormButtonRole,
  context: { isSubmitting: boolean; tooltip?: string | null },
): FormButtonProps => ({
  type:
    role === 'submit' ? 'submit'
    : role === 'reset' ? 'reset'
    : 'button',
  // Disabled only while the request is in flight, to stop a double submit.
  // Disabling on validation errors hides the reason the form won't send;
  // submitting reports the errors and moves focus to the first bad field.
  disabled: context.isSubmitting,
  title: context.tooltip ?? '',
});
