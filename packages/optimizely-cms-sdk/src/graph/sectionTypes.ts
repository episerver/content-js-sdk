import type { GraphClientContext } from './options.js';
import { GET_SECTION_TYPES_QUERY, hasOwnSectionTypes } from './queries.js';

/** How long a content fetch waits for the shared lookup before assuming the default. */
const SECTION_TYPES_WAIT_MS = 3000;

/**
 * One schema lookup per endpoint for the lifetime of the process.
 *
 * The answer is a property of the schema, not of the content being fetched, so
 * it cannot vary by page, preview token or slot. Held at module scope rather
 * than on the client because `getClient()` returns a new client per call, and
 * the in-flight promise is shared so concurrent first requests make one lookup.
 */
const sectionTypesByEndpoint = new Map<
  string,
  Promise<ReadonlySet<string> | undefined>
>();

type SectionTypesResponse = { sectionTypes?: { possibleTypes?: unknown } | null } | null;

async function lookUpSectionTypes(
  context: GraphClientContext,
  endpoint: string,
): Promise<ReadonlySet<string> | undefined> {
  try {
    const data = (await context.request(
      GET_SECTION_TYPES_QUERY,
      {},
      undefined,
      true,
      context.queryDefaults.slot,
    )) as SectionTypesResponse;
    const types = data?.sectionTypes?.possibleTypes;
    if (!Array.isArray(types)) return undefined;
    return new Set((types as Array<{ name: string }>).map(type => type.name));
  } catch {
    // A schema lookup must never stop a page rendering.
    sectionTypesByEndpoint.delete(endpoint);
    return undefined;
  }
}

/**
 * Which content types Graph gives a `composition` field.
 *
 * Costs one request the first time this process talks to an endpoint, and
 * nothing afterwards. Runs alongside the metadata request rather than before
 * it, so even that first call adds no latency.
 *
 * A failed lookup resolves to `undefined` and is not cached, so rendering
 * falls back to assuming only the forms container has the field and a later
 * request can try again.
 */
function getSectionTypes(
  context: GraphClientContext,
): Promise<ReadonlySet<string> | undefined> {
  // Nothing to learn unless the application has a type whose answer could
  // differ from the default. Forms are covered by the fallback, so an app
  // with no sections of its own never pays for this.
  if (!hasOwnSectionTypes()) return Promise.resolve(undefined);

  const endpoint = `${context.graphUrl}::${context.apiKey}`;
  const cached = sectionTypesByEndpoint.get(endpoint);
  if (cached) return cached;

  const pending = lookUpSectionTypes(context, endpoint);
  sectionTypesByEndpoint.set(endpoint, pending);
  return pending;
}

/** Like {@linkcode getSectionTypes}, but a slow lookup falls back to `undefined` for this call only. */
export function getSectionTypesBounded(
  context: GraphClientContext,
): Promise<ReadonlySet<string> | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<undefined>(resolve => {
    timer = setTimeout(() => resolve(undefined), SECTION_TYPES_WAIT_MS);
  });
  return Promise.race([getSectionTypes(context), fallback]).finally(() =>
    clearTimeout(timer),
  );
}
