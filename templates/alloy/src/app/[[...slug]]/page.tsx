import { ContentLayout } from '@/components/base/ContentLayout';
import Footer from '@/components/base/Footer';
import Header from '@/components/base/Header';
import { getClient } from '@optimizely/cms-sdk';
import { setContext, withAppContext } from '@optimizely/cms-sdk/react/server';
import { notFound } from 'next/navigation';
import { pageLocale } from '@/util/locale';

type Props = {
  params: Promise<{
    slug?: string[];
  }>;
};

/** The site root has no slug. A site with one locale serves its start page at `/`, one with several at `/en/`. */
const rootPaths = ['/', '/en/'];

async function getContent(slug?: string[]) {
  const client = getClient();
  const paths = slug ? [`/${slug.join('/')}/`] : rootPaths;

  for (const path of paths) {
    const content = await client.getContentByPath(path);
    if (content.length > 0) {
      return { path, content };
    }
  }

  return { path: paths[0], content: [] };
}

export async function Page({ params }: Props) {
  const { slug } = await params;

  const { path, content } = await getContent(slug);

  if (content.length === 0) {
    notFound();
  }

  // Set initial context for this request (will be used in components or other server functions)
  setContext({
    currentContent: content[0],
    locale: content[0]?._metadata?.locale,
    type: content[0]?.__typename,
    key: content[0]?._metadata?.key,
  });

  const locale = pageLocale(content[0]);

  return (
    <>
      <Header currentPath={path} locale={locale} />
      <ContentLayout content={content[0]} currentPath={path} locale={locale} />
      <Footer currentPath={path} locale={locale} />
    </>
  );
}

export default withAppContext(Page);
