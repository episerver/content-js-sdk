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
  if (getRuleset(normalizedPath)) {
    const decision = await decideForRouting(normalizedPath, userId);

    if (decision) {
      const rewritten = request.nextUrl.clone();
      rewritten.pathname =
        normalizedPath +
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
