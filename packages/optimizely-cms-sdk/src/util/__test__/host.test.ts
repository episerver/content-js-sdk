// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { getHost } from '../host.js';

const headers = (init: Record<string, string>) => new Headers(init);
const trusted = { trustProxy: true };

describe('getHost', () => {
  describe('without a proxy', () => {
    it('uses the Host header with https by default', () => {
      expect(getHost(headers({ host: 'www.example.com' }))).toBe(
        'https://www.example.com',
      );
    });

    it('defaults to https for local hosts too', () => {
      expect(getHost(headers({ host: 'localhost:3001' }))).toBe('https://localhost:3001');
      expect(getHost(headers({ host: '[::1]:3002' }))).toBe('https://[::1]:3002');
    });

    it('uses the explicit protocol option', () => {
      expect(getHost(headers({ host: 'localhost:3000' }), { protocol: 'http' })).toBe(
        'http://localhost:3000',
      );
    });

    it('lowercases the host', () => {
      expect(getHost(headers({ host: 'WWW.Example.COM' }))).toBe(
        'https://www.example.com',
      );
    });

    it('returns undefined when there is no host', () => {
      expect(getHost(headers({}))).toBeUndefined();
      expect(getHost(headers({ host: '' }))).toBeUndefined();
    });

    it('returns undefined for an invalid host', () => {
      expect(getHost(headers({ host: 'bad host' }))).toBeUndefined();
    });

    it('accepts any object with a get method', () => {
      const readonlyHeaders = {
        get: (name: string) => (name === 'host' ? 'a.example.com' : null),
      };
      expect(getHost(readonlyHeaders)).toBe('https://a.example.com');
    });

    it('treats a headers object with its own headers property as headers', () => {
      const nextHeaders = Object.assign(headers({ host: 'a.example.com' }), {
        headers: {},
      });
      expect(getHost(nextHeaders)).toBe('https://a.example.com');
    });
  });

  it('treats a framework request with plain-object headers as headers', () => {
    const koaRequest = {
      url: '/en/',
      headers: { host: 'a.example.com' },
      get: (name: string) => (name === 'host' ? 'a.example.com' : ''),
    };
    expect(getHost(koaRequest)).toBe('https://a.example.com');
  });

  describe('with a Request', () => {
    it('uses the request URL protocol', () => {
      const request = new Request('http://www.example.com/en/', {
        headers: { host: 'www.example.com' },
      });
      expect(getHost(request)).toBe('http://www.example.com');
    });

    it('falls back to the request URL host', () => {
      expect(getHost(new Request('https://shop.example.com:8443/en/'))).toBe(
        'https://shop.example.com:8443',
      );
    });

    it('lets the protocol option override the request URL protocol', () => {
      const request = new Request('http://www.example.com/');
      expect(getHost(request, { protocol: 'https' })).toBe('https://www.example.com');
    });
  });

  describe('ports', () => {
    it('drops default ports', () => {
      expect(getHost(headers({ host: 'example.com:443' }))).toBe('https://example.com');
      expect(getHost(headers({ host: 'example.com:80' }), { protocol: 'http' })).toBe(
        'http://example.com',
      );
    });

    it('keeps non-default ports', () => {
      expect(getHost(headers({ host: 'example.com:8080' }))).toBe(
        'https://example.com:8080',
      );
      expect(getHost(headers({ host: 'example.com:80' }))).toBe('https://example.com:80');
    });
  });

  describe('trustProxy', () => {
    const proxied = {
      host: 'internal:3000',
      forwarded: 'for=192.0.2.60;proto=https;host=www.example.com',
      'x-forwarded-host': 'other.example.com',
      'x-forwarded-proto': 'http',
    };

    it('ignores proxy headers by default', () => {
      expect(getHost(headers(proxied))).toBe('https://internal:3000');
    });

    it('prefers Forwarded over X-Forwarded-* and Host', () => {
      expect(getHost(headers(proxied), trusted)).toBe('https://www.example.com');
    });

    it('uses the first X-Forwarded-* value from chained proxies over Host', () => {
      const init = {
        host: 'internal',
        'x-forwarded-host': 'www.example.com, cdn.example.net',
        'x-forwarded-proto': 'https, http',
      };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com');
    });

    it('uses the first element of a chained Forwarded header', () => {
      const init = {
        forwarded: 'proto=https;host=www.example.com, proto=http;host=cdn.example.net',
      };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com');
    });

    it('parses quoted, case-insensitive Forwarded values', () => {
      const init = {
        forwarded: 'For="[2001:db8::1]:4711";Proto=HTTPS;Host="[2001:db8::2]"',
      };
      expect(getHost(headers(init), trusted)).toBe('https://[2001:db8::2]');
    });

    it('applies X-Forwarded-Port when the host has no port', () => {
      const init = { host: 'www.example.com', 'x-forwarded-port': '8443' };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com:8443');
    });

    it('drops a default X-Forwarded-Port', () => {
      const init = { host: 'www.example.com', 'x-forwarded-port': '443' };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com');
    });

    it('ignores X-Forwarded-Port when the host already has a port', () => {
      const init = {
        'x-forwarded-host': 'www.example.com:8080',
        'x-forwarded-port': '443',
      };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com:8080');
    });

    it('ignores unknown protocols', () => {
      const init = { host: 'www.example.com', 'x-forwarded-proto': 'ftp' };
      expect(getHost(headers(init), trusted)).toBe('https://www.example.com');
    });

    it('falls back to Host when proxy headers are missing', () => {
      expect(getHost(headers({ host: 'www.example.com' }), trusted)).toBe(
        'https://www.example.com',
      );
    });

    it('overrides the Request URL protocol', () => {
      const request = new Request('http://internal/', {
        headers: { 'x-forwarded-host': 'www.example.com', 'x-forwarded-proto': 'https' },
      });
      expect(getHost(request, trusted)).toBe('https://www.example.com');
    });
  });
});
