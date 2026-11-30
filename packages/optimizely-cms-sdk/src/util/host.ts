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
   * request URL's protocol, or `'http'` for localhost and `'https'` otherwise.
   */
  protocol?: Protocol;
};

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const EXPLICIT_PORT = /:\d+$/;
const QUOTED_VALUE = /^"(.*)"$/;

const firstValue = (value?: string | null) =>
  value?.split(',')[0].trim() || undefined;

const unquote = (value: string) => value.replace(QUOTED_VALUE, '$1');

function asProtocol(value?: string): Protocol | undefined {
  const protocol = value?.toLowerCase().replace(/:$/, '');
  return protocol === 'http' || protocol === 'https' ? protocol : undefined;
}

function parseForwarded(value: string | null): Record<string, string> {
  const pairs = (firstValue(value) ?? '')
    .split(';')
    .map((pair) => pair.split('='))
    .filter((parts) => parts.length > 1);

  return Object.fromEntries(
    pairs.map(([key, ...rest]) => [key.trim().toLowerCase(), unquote(rest.join('=').trim())]),
  );
}

function readProxyHeaders(headers: HeaderSource): ProxyInfo {
  const forwarded = parseForwarded(headers.get('forwarded'));

  return {
    host: forwarded.host || firstValue(headers.get('x-forwarded-host')),
    protocol:
      asProtocol(forwarded.proto) ?? asProtocol(firstValue(headers.get('x-forwarded-proto'))),
    port: firstValue(headers.get('x-forwarded-port')),
  };
}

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
  const requestUrl = 'headers' in source ? new URL(source.url) : undefined;
  const headers = 'headers' in source ? source.headers : source;
  const proxy = options.trustProxy ? readProxyHeaders(headers) : {};

  const host = proxy.host ?? firstValue(headers.get('host')) ?? requestUrl?.host;
  if (!host) return undefined;

  const protocol =
    proxy.protocol ??
    options.protocol ??
    asProtocol(requestUrl?.protocol) ??
    (LOOPBACK_HOST.test(host) ? 'http' : 'https');

  return toOrigin(protocol, host, proxy.port);
}
