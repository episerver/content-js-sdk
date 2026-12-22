'use client';

import { useEffect } from 'react';

type Props = {
  /** The FX ruleset `proxy.ts` already decided for this page, control included */
  ruleset: string;
};

/**
 * Confirms, client-side, that this visitor actually saw the arm `proxy.ts` decided for
 * them. The decision itself happens before the page cache is asked, so the server can't
 * tell whether this particular visitor is seeing a copy built just now or one reused from
 * an earlier visitor; only the browser rendering the page knows that for certain.
 */
export function ImpressionBeacon({ ruleset }: Props) {
  useEffect(() => {
    fetch('/api/fx/impression', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ruleset }),
      keepalive: true,
    }).catch(() => {
      // Best-effort: a dropped impression shouldn't break the page for the visitor.
    });
  }, [ruleset]);

  return null;
}
