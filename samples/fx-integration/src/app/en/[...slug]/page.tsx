import { ImpressionBeacon } from '@/components/ImpressionBeacon';
import { CONTROL_VARIATION, decodeDecision, getRuleset } from '@/lib/fx';
import { getClient } from '@optimizely/cms-sdk';
import { OptimizelyComponent } from '@optimizely/cms-sdk/react/server';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{
    slug: string[];
  }>;
};

// Each decided variation gets its own cache entry (see `encodeDecision` in `@/lib/fx`),
// so this page no longer needs to read the visitor's cookie to render - that's what lets
// Next.js cache it at all. Reused for an hour before being rebuilt.
export const revalidate = 3600;

function returnFirst<T>(content: T[]) {
  if (content.length === 0) {
    notFound();
  }

  return content[0];
}

export default async function Page({ params }: Props) {
  const { slug } = await params;

  // proxy.ts appends a `__v_<ruleset>--<variation>` segment to pages under an experiment;
  // strip it back off to find the real content path, and read the decision it carries.
  const decoded = decodeDecision(slug.at(-1));
  const realSlug = decoded ? slug.slice(0, -1) : slug;
  const path = `/en/${realSlug.join('/')}/`;

  // A decision only counts if it's actually for this path's experiment - this guards
  // against a visitor typing a made-up `__v_...` segment onto a different page.
  const decision = decoded?.ruleset === (await getRuleset(path)) ? decoded : null;
  const variation =
    decision && decision.variation !== CONTROL_VARIATION ? decision.variation : null;

  console.log('decoded:', decoded);
  console.log('decision:', decision);
  console.log('variation:', variation);

  const client = getClient();

  const content =
    variation == null ?
      await client.getContentByPath(path).then(returnFirst)
    : await client
        .getContentByPath(path, { variation: { include: 'SOME', value: [variation] } })
        .then(content => {
          console.log('content for variation', variation, ':', content);
          return content.length === 0 ? client.getContentByPath(path) : content;
        })
        .then(returnFirst);

  return (
    <>
      <OptimizelyComponent content={content} />
      {decision && <ImpressionBeacon ruleset={decision.ruleset} />}
    </>
  );
}
