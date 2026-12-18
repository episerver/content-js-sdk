import { getClient, type PreviewParams } from '@optimizely/cms-sdk';
import { ContentLayout } from '@/components/base/ContentLayout';
import Script from 'next/script';
import Header from '@/components/base/Header';
import Footer from '@/components/base/Footer';
import { withAppContext } from '@optimizely/cms-sdk/react/server';
import { NextPreviewComponent } from '@optimizely/cms-sdk/react/nextjs';
import { pageLocale } from '@/util/locale';

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

async function Page({ searchParams }: Props) {
  const client = getClient();

  const content = await client
    .getPreviewContent(
      // TODO: check types in runtime properly
      (await searchParams) as PreviewParams,
    )
    .catch(err => {
      console.log(err.errors);
      console.log(err.request?.query);
      throw err;
    });

  // Get the path from the response metadata
  const path = content._metadata?.url?.hierarchical || '/';
  const locale = pageLocale(content);

  return (
    <>
      <Script
        src={
          new URL(
            '/util/javascript/communicationinjector.js',
            process.env.OPTIMIZELY_CMS_URL,
          ).href
        }
      ></Script>
      <NextPreviewComponent cmsUrl={process.env.OPTIMIZELY_CMS_URL} />
      <Header currentPath={path} locale={locale} />
      <ContentLayout content={content} currentPath={path} locale={locale} />
      <Footer currentPath={path} locale={locale} />
    </>
  );
}

export default withAppContext(Page);
