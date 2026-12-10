type HeaderSource = Pick<Headers, 'get'>;
type Protocol = 'http' | 'https';
type ProxyInfo = { host?: string; protocol?: Protocol; port?: string };

/** Options for {@link getHost}. */
export type GetHostOptions = {
  /**
   * Read the `Forwarded` and `X-Forwarded-*` headers. Enable only behind a proxy
   * that sets them, since clients can forge them otherwise. Defaults to `false`.
   */
  trustProxy?: boolean;
  /**
   * Protocol to use when no trusted header provides one. Defaults to the
   * request URL's protocol, or `'https'`.
   */
  protocol?: Protocol;
};

const EXPLICIT_PORT = /:\d+$/;
const QUOTED_VALUE = /^"(.*)"$/;

// An empty first value counts as absent, so `||` is deliberate
const firstValue = (value?: string | null) =>
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  value?.split(',')[0].trim() || undefined;

const unquote = (value: string) => value.replace(QUOTED_VALUE, '$1');

function asProtocol(value?: string): Protocol | undefined {
  const protocol = value?.toLowerCase().replace(/:$/, '');
  return protocol === 'http' || protocol === 'https' ? protocol : undefined;
}

const parseForwarded = (value: string | null): Record<string, string> =>
  Object.fromEntries(
    (firstValue(value) ?? '')
      .split(';')
      .map(pair => pair.split('='))
      .filter(parts => parts.length > 1)
      .map(([key, ...rest]) => [
        key.trim().toLowerCase(),
        unquote(rest.join('=').trim()),
      ]),
  );

function readProxyHeaders(headers: HeaderSource): ProxyInfo {
  const forwarded = parseForwarded(headers.get('forwarded'));

  return {
    host: forwarded.host || firstValue(headers.get('x-forwarded-host')),
    protocol:
      asProtocol(forwarded.proto) ??
      asProtocol(firstValue(headers.get('x-forwarded-proto'))),
    port: firstValue(headers.get('x-forwarded-port')),
  };
}

// Next.js `headers()` has a `headers` property and Koa's request a relative `url`, so check both.
const isRequest = (source: Request | HeaderSource): source is Request =>
  typeof (source as Request).url === 'string' &&
  typeof (source as Request).headers?.get === 'function';

function toOrigin(protocol: Protocol, host: string, port?: string) {
  try {
    const url = new URL(`${protocol}://${host}`);
    if (port && !EXPLICIT_PORT.test(host)) url.port = port;
    return url.origin;
  } catch {
    return undefined;
  }
}

/**
 * Returns the URL base (`scheme://host[:port]`) of the incoming request, in the
 * format the `host` query option expects. Accepts a Web `Request` or any
 * `Headers`-like object, such as the result of Next.js `headers()`.
 *
 * Proxy headers are read only with `trustProxy`, in this order: `Forwarded`,
 * `X-Forwarded-*`, then `Host`. Returns `undefined` when no host is found.
 */
export function getHost(
  source: Request | HeaderSource,
  options: GetHostOptions = {},
): string | undefined {
  const requestUrl = isRequest(source) ? new URL(source.url) : undefined;
  const headers = isRequest(source) ? source.headers : source;
  const proxy = options.trustProxy ? readProxyHeaders(headers) : {};

  const host = proxy.host ?? firstValue(headers.get('host')) ?? requestUrl?.host;
  if (!host) return undefined;

  const protocol =
    proxy.protocol ?? options.protocol ?? asProtocol(requestUrl?.protocol) ?? 'https';

  return toOrigin(protocol, host, proxy.port);
}
