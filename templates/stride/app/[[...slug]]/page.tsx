import { getClient } from '@optimizely/cms-sdk';
import {
  OptimizelyComponent,
  setContext,
  withAppContext,
} from '@optimizely/cms-sdk/react/server';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';

type Props = {
  params: Promise<{ slug?: string[] }>;
};

/** The site root has no slug. A site with one locale serves its start page at `/`, one with several at `/en`. */
const rootSlugs = [[], ['en']];

const getContentBySlug = cache(async (slug: String[]) => {
  const path = `/${slug.join('/')}`;
  const result = await getClient().getContentByPath(path);

  if (result.length === 0) {
    return null;
  }

  return result[0];
});

async function getContent(slug?: string[]) {
  if (slug) {
    return getContentBySlug(slug);
  }

  for (const rootSlug of rootSlugs) {
    const content = await getContentBySlug(rootSlug);
    if (content !== null) {
      return content;
    }
  }

  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const content = await getContent(slug);

  if (content === null) {
    return {
      title: 'Stride — Page Not Found',
    };
  }

  // TODO: Add SEO fields and render as metadata
  return {
    title: `Stride — ${content._metadata.displayName}`,
    description: '',
  };
}

export async function Page({ params }: Props) {
  const { slug } = await params;
  const content = await getContent(slug);

  if (content === null) {
    notFound();
  }

  setContext({
    currentContent: content,
    key: content._metadata.key,
    type: content._metadata.types[0],
    locale: content._metadata.fallbackForLocale ?? content._metadata.locale,
  });

  return <OptimizelyComponent content={content} />;
}

export default withAppContext(Page);
