/**
 * Client for the Opal (ADS) annotation API: creates or updates the annotation
 * (labels, instructions) of ONE component in an already-connected source.
 * Contract: opal-app docs/tech-spec/design-systems/annotations.md (unmerged PR #11749).
 * How the token is obtained is undecided (03-12), so the connection is passed in.
 */

import { adsErrors } from '../error.js';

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

type WriteOptions = {
  /** Take over a record owned by another origin. Only ever set by an explicit user choice */
  takeOwnership?: boolean;
};

const TIMEOUT_MS = 30_000;
const MAX_INSTRUCTIONS = 4000;
// 1-512 printable ASCII characters, no spaces
const TARGET_PATTERN = /^[\x21-\x7e]{1,512}$/;

const { AnnotationError } = adsErrors;

export const contentTypeTarget = (key: string) => `cms://contentType/${key}`;

/** The annotation ID is the target URI as unpadded base64url */
export function encodeAnnotationId(target: string): string {
  if (!TARGET_PATTERN.test(target))
    throw new AnnotationError('invalid', `Invalid annotation target "${target}"`);
  return Buffer.from(target, 'utf8').toString('base64url');
}

function buildBody(patch: AnnotationPatch): string {
  // Allowlist by construction: unknown fields are rejected by Opal, so never forward them.
  // `undefined` is dropped by JSON.stringify, `null` is kept
  const { labels, instructions, target_revision } = patch;

  if (labels === undefined && instructions === undefined && target_revision === undefined)
    throw new AnnotationError(
      'invalid',
      'Nothing to send: the annotation patch is empty',
    );

  if (typeof instructions === 'string' && instructions.length > MAX_INSTRUCTIONS)
    throw new AnnotationError(
      'invalid',
      `Instructions are ${instructions.length} characters; the maximum is ${MAX_INSTRUCTIONS}`,
    );

  return JSON.stringify({ labels, instructions, target_revision });
}

function buildUrl(connection: AdsConnection, target: string, options: WriteOptions): URL {
  if (!URL.canParse(connection.gatewayUrl))
    throw new AnnotationError('invalid', 'The Opal gateway URL is not a valid URL');

  const gateway = new URL(connection.gatewayUrl);
  // The bearer token must never travel over plain HTTP
  if (gateway.protocol !== 'https:')
    throw new AnnotationError('invalid', 'The Opal gateway URL must use https');

  const url = new URL(
    `${gateway.origin}/instructions-service/api/v1/design-systems/sources/${encodeURIComponent(connection.sourceId)}/annotations/${encodeAnnotationId(target)}`,
  );
  url.searchParams.set('origin', 'sdk');
  if (options.takeOwnership === true) url.searchParams.set('take_ownership', 'true');
  return url;
}

const describeProblem = (entry: unknown) =>
  typeof entry === 'string' ? entry : JSON.stringify(entry);

async function toError(response: Response, target: string, sourceId: string) {
  const body = await response.json().catch(() => undefined);
  const detail =
    typeof body?.detail === 'object' && body.detail ? body.detail : (body ?? {});
  const code: unknown = detail.code;
  const { status } = response;

  if (status === 401 || status === 403)
    return new AnnotationError(
      'auth',
      `Opal refused the request (HTTP ${status}). Check the token and instance ID; writing needs the manage_brands permission and the design_systems feature`,
    );
  if (status === 404)
    return new AnnotationError(
      'source-not-found',
      `Opal source "${sourceId}" was not found for this instance. Connect the CMS as a source in ADS first`,
    );
  if (status === 409 && code === 'annotation_owned_by_other_origin') {
    const owner = typeof detail.owner === 'string' ? detail.owner : 'another origin';
    return new AnnotationError(
      'owned-by-other-origin',
      `The annotation for ${target} is owned by "${owner}" in Opal, so it was not changed. Take ownership explicitly to overwrite it`,
      owner,
    );
  }
  if (status === 409 && code === 'annotation_write_contended')
    return new AnnotationError('contended', `Another write to ${target} was in progress`);
  if (status === 412)
    return new AnnotationError(
      'precondition',
      `A write precondition failed for ${target}`,
    );
  if (status === 422 && code === 'annotation_labels_invalid') {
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
  if (status >= 500)
    return new AnnotationError(
      'unavailable',
      `Opal failed to handle the request (HTTP ${status})`,
    );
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
  target: string,
  patch: AnnotationPatch,
  options: WriteOptions = {},
): Promise<AnnotationWriteResult> {
  const body = buildBody(patch);
  const url = buildUrl(connection, target, options);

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
        `timed out after ${TIMEOUT_MS / 1000}s`
      : (error as Error).message;
    throw new AnnotationError('unavailable', `Could not reach Opal: ${reason}`);
  }

  if (!response.ok) throw await toError(response, target, connection.sourceId);

  return {
    outcome: response.status === 201 ? 'created' : 'updated',
    etag: response.headers.get('ETag'),
  };
}
