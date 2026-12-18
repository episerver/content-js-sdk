/**
 * Client for the Opal (ADS) annotation API: creates or updates the annotation
 * (labels, instructions) of ONE component in an already-connected source.
 * Contract: opal-app docs/tech-spec/design-systems/annotations.md (unmerged PR #11749).
 * How the token is obtained is undecided (03-12), so the connection is passed in.
 */

import { adsErrors } from '../error.js';
import { HTTP_STATUS } from '../../util/general.js';

export type AdsConnection = {
  /** Opal API gateway, e.g. `https://opal.example.com`. Must be https */
  gatewayUrl: string;
  /** Opal-recognized bearer token. Never logged or put in a URL */
  token: string;
  /** Opal instance ID, sent as `X-Instance-Id` */
  instanceId: string;
  /** ID of the connected source in Opal (not a CMS or instance ID) */
  sourceId: string;
};

/** Wire shape. A field left out is unchanged, `null` clears it */
export type AnnotationPatch = {
  labels?: string[] | null;
  instructions?: string | null;
  target_revision?: string | null;
};

export type AnnotationWriteResult = {
  outcome: 'created' | 'updated';
  etag: string | null;
};

/** One annotation write */
export type AnnotationWrite = {
  /** Annotation target URI, e.g. `cms://contentType/Hero` */
  target: string;
  patch: AnnotationPatch;
  /** Take over a record owned by another origin. Only ever set by an explicit user choice */
  takeOwnership?: boolean;
};

const MS_PER_SECOND = 1000;
const TIMEOUT_MS = 30 * MS_PER_SECOND;
const MAX_INSTRUCTIONS = 4000;
// 1-512 printable ASCII characters, no spaces
const TARGET_PATTERN = /^[\x21-\x7e]{1,512}$/;

const { AnnotationError } = adsErrors;

/** The annotation target URI of a content type */
export const contentTypeTarget = (key: string): string => `cms://contentType/${key}`;

/** The annotation ID is the target URI as unpadded base64url */
export function encodeAnnotationId(target: string): string {
  if (!TARGET_PATTERN.test(target)) {
    throw new AnnotationError('invalid', `Invalid annotation target "${target}"`);
  }
  return Buffer.from(target, 'utf8').toString('base64url');
}

function buildBody(patch: AnnotationPatch): string {
  // Allowlist by construction: unknown fields are rejected by Opal, so never forward them.
  // `undefined` is dropped by JSON.stringify, `null` is kept
  const { labels, instructions, target_revision } = patch;

  if (
    labels === undefined &&
    instructions === undefined &&
    target_revision === undefined
  ) {
    throw new AnnotationError(
      'invalid',
      'Nothing to send: the annotation patch is empty',
    );
  }

  if (typeof instructions === 'string' && instructions.length > MAX_INSTRUCTIONS) {
    throw new AnnotationError(
      'invalid',
      `Instructions are ${instructions.length} characters; the maximum is ${MAX_INSTRUCTIONS}`,
    );
  }

  return JSON.stringify({ labels, instructions, target_revision });
}

/** The gateway origin. Throws unless the URL is valid https: the token must never travel over plain HTTP */
export function gatewayOrigin(gatewayUrl: string): string {
  if (!URL.canParse(gatewayUrl)) {
    throw new AnnotationError('invalid', 'The Opal gateway URL is not a valid URL');
  }

  const gateway = new URL(gatewayUrl);
  if (gateway.protocol !== 'https:') {
    throw new AnnotationError('invalid', 'The Opal gateway URL must use https');
  }
  return gateway.origin;
}

/** Throws what a real write would throw before any request: empty patch, long instructions, bad target */
export function checkWrite(target: string, patch: AnnotationPatch): void {
  buildBody(patch);
  encodeAnnotationId(target);
}

function buildUrl(
  connection: AdsConnection,
  target: string,
  takeOwnership: boolean,
): URL {
  const url = new URL(
    `${gatewayOrigin(connection.gatewayUrl)}/instructions-service/api/v1/design-systems/sources/${encodeURIComponent(connection.sourceId)}/annotations/${encodeAnnotationId(target)}`,
  );
  url.searchParams.set('origin', 'sdk');
  if (takeOwnership) url.searchParams.set('take_ownership', 'true');
  return url;
}

const describeProblem = (entry: unknown) =>
  typeof entry === 'string' ? entry : JSON.stringify(entry);

async function toError(
  response: Response,
  target: string,
  sourceId: string,
): Promise<InstanceType<typeof AnnotationError>> {
  const body = await response.json().catch(() => undefined);
  const detail =
    typeof body?.detail === 'object' && body.detail ? body.detail : (body ?? {});
  const code: unknown = detail.code;
  const { status } = response;

  if (status === HTTP_STATUS.UNAUTHORIZED || status === HTTP_STATUS.FORBIDDEN) {
    return new AnnotationError(
      'auth',
      `Opal refused the request (HTTP ${status}). Check the token and instance ID; writing needs the manage_brands permission and the design_systems feature`,
    );
  }
  if (status === HTTP_STATUS.NOT_FOUND) {
    return new AnnotationError(
      'source-not-found',
      `Opal source "${sourceId}" was not found for this instance. Connect the CMS as a source in ADS first`,
    );
  }
  if (status === HTTP_STATUS.CONFLICT && code === 'annotation_owned_by_other_origin') {
    const owner = typeof detail.owner === 'string' ? detail.owner : 'another origin';
    return new AnnotationError(
      'owned-by-other-origin',
      `The annotation for ${target} is owned by "${owner}" in Opal, so it was not changed. Take ownership explicitly to overwrite it`,
      owner,
    );
  }
  if (status === HTTP_STATUS.CONFLICT && code === 'annotation_write_contended') {
    return new AnnotationError('contended', `Another write to ${target} was in progress`);
  }
  if (status === HTTP_STATUS.PRECONDITION_FAILED) {
    return new AnnotationError(
      'precondition',
      `A write precondition failed for ${target}`,
    );
  }
  if (
    status === HTTP_STATUS.UNPROCESSABLE_ENTITY &&
    code === 'annotation_labels_invalid'
  ) {
    const problems =
      Array.isArray(detail.errors) ? detail.errors.map(describeProblem) : [];
    return new AnnotationError(
      'invalid-labels',
      [
        `Opal rejected the labels for ${target} (taxonomy version ${detail.taxonomy_version ?? 'unknown'})`,
        ...problems.map((p: string) => `  - ${p}`),
      ].join('\n'),
    );
  }
  if (status === HTTP_STATUS.TOO_MANY_REQUESTS) {
    return new AnnotationError(
      'unavailable',
      'Opal is rate limiting requests (HTTP 429). Try again later',
    );
  }
  if (status >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
    return new AnnotationError(
      'unavailable',
      `Opal failed to handle the request (HTTP ${status})`,
    );
  }
  return new AnnotationError(
    'rejected',
    `Opal rejected the request for ${target} (HTTP ${status}${code ? `, ${String(code)}` : ''})`,
  );
}

/**
 * Create or update the annotation of one target. Written blind (no If-Match), so it
 * overwrites whatever the SDK last wrote. Another owner's record is never touched
 * unless `takeOwnership` is explicitly true.
 */
export async function patchAnnotation(
  connection: AdsConnection,
  { target, patch, takeOwnership = false }: AnnotationWrite,
): Promise<AnnotationWriteResult> {
  const body = buildBody(patch);
  const url = buildUrl(connection, target, takeOwnership);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${connection.token}`,
        'X-Instance-Id': connection.instanceId,
        'Content-Type': 'application/merge-patch+json',
      },
      body,
      redirect: 'error', // do not follow a redirect with the token
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const reason =
      (error as Error).name === 'TimeoutError' ?
        `timed out after ${TIMEOUT_MS / MS_PER_SECOND}s`
      : [(error as Error).message, ((error as Error).cause as Error | undefined)?.message]
          .filter(Boolean)
          .join(': ');
    throw new AnnotationError('unavailable', `Could not reach Opal: ${reason}`);
  }

  if (!response.ok) throw await toError(response, target, connection.sourceId);

  return {
    outcome: response.status === HTTP_STATUS.CREATED ? 'created' : 'updated',
    etag: response.headers.get('ETag'),
  };
}
