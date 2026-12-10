import createClient from 'openapi-fetch';
import type { Client } from 'openapi-fetch';
import { readEnvCredentials } from './config.js';
import { credentialErrors, OptimizelyCliError } from './error.js';
import type { OauthPaths } from './apiSchema/gatewayAuthTypes.js';
import type { paths } from './apiSchema/openapi-schema-types.js';

const DEFAULT_GATEWAY_URL = 'https://api.cms.optimizely.com';

/** CMS REST API version, used in request URLs and versioned media types */
export const API_VERSION = 'v1';

type Credentials = { clientId: string; clientSecret: string };

/** CMS REST API client */
export type RestApiClient = Client<paths>;

// Matches: api.cms.optimizely.com, api.cmstest.optimizely.com, api-<tenant>.cms*.optimizely.com
const isSaasApiGateway = (url: string): boolean =>
  /^https:\/\/api(-[^.]+)?\.cms[^.]*\.optimizely\.com$/.test(url);

/** Resolves the CMS host from the flag, the environment or the SaaS default, without a trailing slash. */
// An empty flag or environment variable falls back too, so `||` is deliberate
export const resolveHost = (host?: string): string =>
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  (host || process.env.OPTIMIZELY_CMS_API_URL || DEFAULT_GATEWAY_URL).replace(/\/$/, '');

function rootUrl({
  host,
  shouldOmitVersion = false,
}: { host?: string; shouldOmitVersion?: boolean } = {}): string {
  const baseUrl = resolveHost(host);

  // PaaS instances always require /_cms prefix and version
  if (!isSaasApiGateway(baseUrl)) return `${baseUrl}/_cms/${API_VERSION}`;

  // SaaS gateways: the token endpoint has no version segment
  if (shouldOmitVersion) return baseUrl;

  return `${baseUrl}/${API_VERSION}`;
}

const toConnectionError = (error: unknown): unknown =>
  (
    error instanceof Error &&
    (error.cause as { code?: string } | undefined)?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT'
  ) ?
    new OptimizelyCliError(
      'Node is not accepting the self-signed certificates by default. Please set NODE_TLS_REJECT_UNAUTHORIZED=0 in your environment variables and try again.',
    )
  : error;

/** Exchange client credentials for a CMS access token */
export async function getToken(
  { clientId, clientSecret }: Credentials,
  host?: string,
): Promise<string> {
  const client = createClient<OauthPaths>({
    baseUrl: rootUrl({ host, shouldOmitVersion: true }),
  });

  try {
    const { response, data, error } = await client.POST('/oauth/token', {
      body: {
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      },
    });

    if (!response.ok) {
      const isInvalidClient =
        // In CMS production
        error?.error === 'invalid_client' ||
        error?.code === 'invalid_client' ||
        // In CMS test
        error?.code === 'AUTHENTICATION_ERROR';

      if (isInvalidClient) throw new credentialErrors.InvalidCredentials();

      throw new OptimizelyCliError(
        'Something went wrong when trying to fetch token. Please try again',
      );
    }

    if (!data) {
      throw new OptimizelyCliError(
        'The endpoint `/oauth/token` did not respond with data',
      );
    }

    return data.access_token;
  } catch (error) {
    throw toConnectionError(error);
  }
}

/** Create a CMS REST API client authenticated with the given credentials */
export async function createRestApiClient({
  host,
  ...credentials
}: Credentials & { host?: string }): Promise<RestApiClient> {
  const baseUrl = rootUrl({ host });
  const accessToken = await getToken(credentials, host);

  return createClient<paths>({
    baseUrl,
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  });
}

/** Create a CMS REST API client using the credentials from environment variables */
export const createApiClient = async (host?: string): Promise<RestApiClient> =>
  createRestApiClient({ ...readEnvCredentials(), host });
