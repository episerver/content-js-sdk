import { nanoid } from 'nanoid';
import { NextRequest, NextResponse } from 'next/server';
import {
  CONTROL_VARIATION,
  decideForRouting,
  encodeDecision,
  getRuleset,
} from '@/lib/fx';

export default async function proxy(request: NextRequest) {
  const existingUserId = request.cookies.get('user_id');
  const userId = existingUserId?.value ?? nanoid();

  const { pathname } = request.nextUrl;
  const normalizedPath = pathname.endsWith('/') ? pathname : `${pathname}/`;

  let response = NextResponse.next();

  // Decide before any cache is asked, so the page can store one copy per variation
  // instead of one shared copy per URL. The impression itself fires later, client-side,
  // once the decided arm actually renders - see `ImpressionBeacon` and `confirmImpression`.
  if (await getRuleset(normalizedPath)) {
    const decision = await decideForRouting(normalizedPath, userId);

    // `decision` is only `null` if `getRuleset` stopped returning a ruleset for this path
    // between the check above and this call - the target URL cache expired mid-request and
    // the flag was removed in FX in that same window. In that rare case, skip the rewrite
    // and fall through to `NextResponse.next()`, serving the plain, un-decided page.
    if (decision) {
      // Append the encoded decision as an extra path segment and rewrite the request to
      // it. `NextResponse.rewrite` changes which page Next.js resolves and caches for
      // *this* request only - the visitor's browser and address bar still see the
      // original URL (e.g. `/en/landing`), never the longer internal one. Because the
      // segment encodes the decision, each variation resolves to a different internal
      // path, so Next.js's page cache naturally stores one HTML copy per variation
      // instead of one shared copy for every visitor to `/en/landing`.
      const rewritten = request.nextUrl.clone();
      rewritten.pathname =
        normalizedPath +
        // `decision.variation` is `null` when FX enrolled this visitor in the experiment
        // but no CMS variation applies (e.g. the flag is off, or no rule matched) - encode
        // that as the explicit `CONTROL_VARIATION` token so it still gets its own cache
        // entry and its own impression, distinct from a path with no experiment at all.
        encodeDecision(decision.ruleset, decision.variation ?? CONTROL_VARIATION);
      response = NextResponse.rewrite(rewritten);
    }
  }

  if (!existingUserId) {
    request.cookies.set('user_id', userId);
    response.cookies.set('user_id', userId);
  }

  return response;
}
