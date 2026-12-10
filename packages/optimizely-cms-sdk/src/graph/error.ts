/** Represents the request sent to graph */
type GraphRequest = {
  /** Query sent to Graph */
  query: string;

  /** Variables sent to Graph */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- public API
  variables: Record<string, any>;
};

/** Super-class for all errors related to Optimizely Graph */
export class OptimizelyGraphError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OptimizelyGraphError';
  }
}

// Note: maybe we want to create an abstraction called `GraphCreateQueryError`
// to group all errors that happen before the request?

/**
 * Thrown when a content type is referred but can't be found by the SDK.
 */
export class GraphMissingContentTypeError extends OptimizelyGraphError {
  contentType: string;

  constructor(contentType: string) {
    super(
      `Content type "${contentType}" is not available in the component registry. Register the content type with "initContentTypeRegistry()".`,
    );
    this.name = 'GraphMissingContentTypeError';
    this.contentType = contentType;
  }
}

/**
 * Thrown when GraphQL query generation fails due to invalid content type definitions.
 */
export class GraphQueryGenerationError extends OptimizelyGraphError {
  parentContentType?: string;
  contentType?: string;
  propertyName?: string;

  constructor(options?: {
    parentContentType?: string;
    contentType?: string;
    propertyName?: string;
  }) {
    let message: string;

    // Special case: undefined content type
    if (!options?.contentType || options.contentType === 'undefined') {
      const parentInfo =
        options?.parentContentType ?
          `\nDetected in property of type 'component' or 'content' within parent content type "${options?.parentContentType}".\n` +
          `Check the 'contentType', 'allowedTypes', or 'restrictedTypes' property fields.\n\n`
        : '\n\n';
      message =
        `Content type is undefined. ${parentInfo}Common causes:\n` +
        `- Content type defined in client component - not serializable across server/client boundary\n` +
        `- Content type imported before it's initialized\n\n` +
        `To fix:\n` +
        `1. Move content type definitions to shared file (e.g., content-types.ts) without "use client"\n` +
        `2. Import content types from shared file\n` +
        `3. Ensure content type registry initialized before rendering`;
    } else {
      // Generic query generation error
      const prop = options.propertyName ? ` (property "${options.propertyName}")` : '';
      message = `Failed to generate GraphQL query for content type "${options.contentType}"${prop}`;
    }

    super(message);
    this.name = 'GraphQueryGenerationError';
    this.contentType = options?.contentType;
    this.propertyName = options?.propertyName;
  }
}

/**
 * Thrown when fragment generation exceeds the configured threshold
 * for a content area without type constraints.
 */
export class GraphFragmentThresholdError extends OptimizelyGraphError {
  contentType: string;
  fragmentCount: number;
  threshold: number;

  constructor(contentType: string, fragmentCount: number, threshold: number) {
    super(
      `Fragment generation for "${contentType}" produced ${fragmentCount} inner fragments, ` +
        `exceeding the configured limit of ${threshold}. ` +
        `Add "allowedTypes" or "restrictedTypes" to the content area property ` +
        `to narrow which content types are included, ` +
        `or increase "fragment.maxThreshold" in your graph configuration if this is intentional.`,
    );
    this.name = 'GraphFragmentThresholdError';
    this.contentType = contentType;
    this.fragmentCount = fragmentCount;
    this.threshold = threshold;
  }
}

/** Errors related to the response */
export class GraphResponseError extends OptimizelyGraphError {
  request: GraphRequest;
  constructor(message: string, options: { request: GraphRequest }) {
    super(message);
    this.request = options.request;
    this.name = 'GraphResponseError';
  }
}

/** Thrown when the GraphQL server responded with an HTTP error (401, 404...) */
export class GraphHttpResponseError extends GraphResponseError {
  status: number;

  constructor(message: string, options: { status: number; request: GraphRequest }) {
    const msg = `HTTP ${options.status}: ${message}`;
    super(msg, options);
    this.status = options.status;
    this.name = 'GraphHttpResponseError';
  }
}

/** Thrown when the GraphQL server responded with a GraphQL related error (syntax, semantic errors...) */
export class GraphContentResponseError extends GraphHttpResponseError {
  errors: Array<{ message: string }>;

  constructor(
    errors: Array<{ message: string }>,
    options: { status: number; request: GraphRequest },
  ) {
    let message =
      errors.length === 1 ?
        errors[0].message
      : `${errors.length} errors in the GraphQL query. Check "errors" object.`;

    if (message.startsWith('Unknown type') || message.startsWith('Cannot query field')) {
      message += ` Ensure your CMS content types are in sync with the types defined in your application, as inconsistencies may cause query issues. Use the "@optimizely/cms-cli" CLI to push or reconcile your local definitions with the CMS.`;
    } else if (message.startsWith('Syntax Error')) {
      message += ' Try again later. If the error persists, contact Optimizely support.';
    }

    super(message, options);

    this.errors = errors;
    this.name = 'GraphContentResponseError';
  }
}
