export type ValidatorType =
  | 'requirevalidator'
  | 'emailvalidator'
  | 'integervalidator'
  | 'positiveintegervalidator'
  | 'decimalvalidator'
  | 'urlvalidator'
  | 'regularexpressionvalidator';

export type ValidatorModel = {
  message: string;
  validationCssClass?: string | null;
  additionalAttributes?: Record<string, string>;
};

export type BaseValidator = {
  type: string;
  description?: string | null;
  model: ValidatorModel;
  jsPattern?: string;
  pattern?: string;
};

export type SimplifiedValidator = {
  type: string;
  errorMessage: string;
};

export type Validator = BaseValidator | SimplifiedValidator;

export type FormFieldError = {
  validator: Validator;
  isValid: boolean;
};

export const VALIDATION_PATTERNS = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  integer: /^-?\d+$/,
  positiveInteger: /^\d+$/,
  decimal: /^-?\d+(\.\d+)?$/,
} as const;

const isSimplifiedValidator = (validator: Validator): validator is SimplifiedValidator =>
  'errorMessage' in validator;

const isBaseValidator = (validator: Validator): validator is BaseValidator =>
  'model' in validator;

/** The validator's error message, in either of the shapes the CMS sends */
export const extractErrorMessage = (validator: Validator): string =>
  isSimplifiedValidator(validator) ?
    validator.errorMessage
  : (validator.model?.message ?? '');

/** The validator's type, lower-cased, with the `requiredvalidator` spelling normalised */
export const extractValidatorType = (validator: Validator): ValidatorType => {
  const type = validator.type.toLowerCase();
  if (type === 'requirevalidator' || type === 'requiredvalidator') {
    return 'requirevalidator';
  }
  return type as ValidatorType;
};

/** Runs every validator against the value, reporting each one's outcome */
export const validateField = (
  value: string,
  validators?: Validator[],
): FormFieldError[] => {
  if (!validators || validators.length === 0) return [];

  return validators.map(validator => {
    let isValid = true;
    const validatorType = extractValidatorType(validator);

    switch (validatorType) {
      case 'requirevalidator':
        isValid = value.trim().length > 0;
        break;

      case 'emailvalidator':
        isValid = value.length === 0 || VALIDATION_PATTERNS.email.test(value);
        break;

      case 'integervalidator':
        isValid = value.length === 0 || VALIDATION_PATTERNS.integer.test(value);
        break;

      case 'positiveintegervalidator':
        isValid = value.length === 0 || VALIDATION_PATTERNS.positiveInteger.test(value);
        break;

      case 'decimalvalidator':
        isValid = value.length === 0 || VALIDATION_PATTERNS.decimal.test(value);
        break;

      case 'urlvalidator':
        isValid =
          value.length === 0 ||
          (() => {
            try {
              new URL(value);
              return true;
            } catch {
              return false;
            }
          })();
        break;

      case 'regularexpressionvalidator':
        isValid =
          value.length === 0 ||
          (() => {
            if (!isBaseValidator(validator)) return true;
            const pattern = validator.jsPattern ?? validator.pattern;
            if (!pattern) return true;
            try {
              return new RegExp(pattern).test(value);
            } catch {
              return false;
            }
          })();
        break;

      default:
        isValid = true;
    }

    return { validator, isValid };
  });
};

/** The messages of the failed validations */
export const getErrorMessages = (errors: FormFieldError[]): string[] =>
  errors
    .filter(error => !error.isValid)
    .map(error => extractErrorMessage(error.validator));

/** Whether any of the validators makes the field required */
export const isFieldRequired = (validators?: Validator[]): boolean =>
  (validators ?? []).some(v => extractValidatorType(v) === 'requirevalidator');

/** The native HTML validation attributes (`required`, `type`, `pattern`) the validators map to */
export const getHtmlValidationAttributes = (
  validators?: Validator[],
): Record<string, string | boolean> => {
  if (!validators) return {};

  const typeMap: Record<
    ValidatorType,
    (v: Validator) => Record<string, string | boolean> | null
  > = {
    requirevalidator: () => ({ required: true }),
    emailvalidator: () => ({ type: 'email' }),
    integervalidator: () => ({}),
    positiveintegervalidator: () => ({}),
    decimalvalidator: () => ({}),
    urlvalidator: () => ({}),
    regularexpressionvalidator: v => {
      if (!isBaseValidator(v)) return null;
      const pattern = v.jsPattern ?? v.pattern;
      return pattern ? { pattern } : null;
    },
  };

  return validators.reduce<Record<string, string | boolean>>(
    (acc, validator) => ({
      ...acc,
      ...typeMap[extractValidatorType(validator)]?.(validator),
    }),
    {},
  );
};

/** The name a field submits under: its submission name, then its label */
export const getFieldName = (field: {
  SubmissionFieldName?: string | null;
  Label?: string | null;
}): string =>
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- a blank name falls back too
  field.SubmissionFieldName || field.Label || '';

/**
 * Reads a `Validators` property.
 *
 * The CMS models it as free-form JSON, so it arrives as `unknown` and every
 * caller would otherwise repeat the same unchecked cast.
 */
export const toValidators = (value: unknown): Validator[] =>
  Array.isArray(value) ? (value as Validator[]) : [];

/** One choice in a choice or selection element. */
export type SelectionOption = {
  label: string;
  value: string;
  selected?: boolean;
};

/** Reads the `Options` property of a choice or selection element. */
export const getSelectionOptions = (field: { Options?: unknown }): SelectionOption[] => {
  const options = field.Options;
  if (Array.isArray(options)) return options as SelectionOption[];
  if (typeof options === 'string') {
    try {
      const parsed = JSON.parse(options);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};
