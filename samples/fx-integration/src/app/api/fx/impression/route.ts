import { confirmImpression } from '@/lib/fx';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Fires the real impression for a decision `proxy.ts` already made for this visitor.
 * Called from `ImpressionBeacon` once the decided arm renders in the browser, since a
 * page served from a cached copy can't count a visitor the moment that copy was built.
 */
export async function POST(request: NextRequest) {
  const userId = request.cookies.get('user_id')?.value;
  const { ruleset } = (await request.json()) as { ruleset?: unknown };

  if (!userId || typeof ruleset !== 'string') {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  await confirmImpression(ruleset, userId);

  return NextResponse.json({ ok: true });
}
