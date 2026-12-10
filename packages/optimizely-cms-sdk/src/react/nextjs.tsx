'use client';

// next/navigation (optional peer) resolves in the CJS build but not the ESM one
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- see above
// @ts-ignore
import { useRouter } from 'next/navigation';
import { PreviewComponent } from './client.js';
import { useTransition, type JSX, type ReactNode } from 'react';

export type NextPreviewComponentProps = {
  /**
   * Delay in ms between the CMS reporting a save as ready and navigating. False to
   * disable. Merges back-to-back saves into one refresh.
   * @default 50
   */
  refreshTimeout?: number | false;

  /**
   * Optional loading indicator shown during refresh delay.
   */
  children?: ReactNode;

  /** The CMS URL for retrying media with the preview token. See `PreviewComponentProps.cmsUrl`. */
  cmsUrl?: string;
};

/**
 * Next.js-specific PreviewComponent with automatic router integration.
 * Handles soft refresh (router.refresh) for same-URL updates and navigation for different URLs.
 *
 * @example
 * ```tsx
 * import { NextPreviewComponent } from '@optimizely/cms-sdk/react/nextjs';
 *
 * export default function PreviewPage() {
 *   return <NextPreviewComponent refreshTimeout={50} />;
 * }
 * ```
 */
export function NextPreviewComponent({
  refreshTimeout = 50,
  children,
  cmsUrl,
}: NextPreviewComponentProps = {}): JSX.Element {
  const router = useRouter();

  // `router.refresh()` and `router.push()` return void, so the loading indicator would
  // otherwise disappear a microtask later. Inside a transition `isPending` stays true
  // until the new Server Component payload has actually landed.
  const [isPending, startTransition] = useTransition();

  return (
    <PreviewComponent
      refreshTimeout={refreshTimeout}
      busy={isPending}
      cmsUrl={cmsUrl}
      onNavigate={(url: string, isSameUrl: boolean) => {
        startTransition(() => {
          if (isSameUrl) {
            // Same URL - soft refresh to revalidate Server Components
            router.refresh();
          } else {
            // Different URL - client-side navigation
            const parsed = new URL(url);
            router.push(parsed.pathname + parsed.search, { scroll: false });
          }
        });
      }}
    >
      {children}
    </PreviewComponent>
  );
}
