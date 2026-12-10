'use client';

import type { JSX, ReactNode } from 'react';
import { createContext, useContext, useState, useSyncExternalStore } from 'react';
import {
  createSubmissionStore,
  type SubmissionState,
  type SubmissionStore,
} from '../../core/forms/controller.js';
import { OptimizelyReactError } from '../error.js';

const FormSubmissionContext = createContext<SubmissionStore | undefined>(undefined);

/** The underlying store, for `FormWrapper`, which writes to it rather than reading it. */
export function useFormSubmissionStore(): SubmissionStore {
  const store = useContext(FormSubmissionContext);
  if (!store) {
    throw new OptimizelyReactError(
      'useFormSubmission must be used within a FormSubmissionProvider',
    );
  }
  return store;
}

/** Returns the form's submission state and a setter for its status. */
export function useFormSubmission(): SubmissionState & {
  setStatus: SubmissionStore['setStatus'];
} {
  const store = useFormSubmissionStore();
  const state = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  return { ...state, setStatus: store.setStatus };
}

type FormSubmissionProviderProps = {
  children: ReactNode;
};

/** Provides a submission store to the forms below it. */
export function FormSubmissionProvider({
  children,
}: FormSubmissionProviderProps): JSX.Element {
  const [store] = useState(createSubmissionStore);

  return (
    <FormSubmissionContext.Provider value={store}>
      {children}
    </FormSubmissionContext.Provider>
  );
}
