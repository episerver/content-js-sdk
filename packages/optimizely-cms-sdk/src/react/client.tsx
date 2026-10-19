'use client';
import {
  useState,
  useEffect,
  type ReactNode,
  type FunctionComponent,
  type PropsWithChildren,
} from 'react';
import {
  createContentSavedListener,
  type NavigateCallback,
} from '../core/preview/contentSaved.js';

export type { NavigateCallback };

export type PreviewComponentProps = {
  /**
   * Custom navigation handler. If not provided, uses window.location.replace.
   * @example Next.js
   * const router = useRouter();
   * <PreviewComponent onNavigate={(url, isSameUrl) => {
   *   if (isSameUrl) {
   *     router.refresh();
   *   } else {
   *     const parsed = new URL(url);
   *     router.push(parsed.pathname + parsed.search);
   *   }
   * }} />
   */
  onNavigate?: NavigateCallback;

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

  /**
   * Keeps the loading indicator visible while the caller is still navigating.
   * Needed because router APIs like Next.js `router.refresh()` return `void`,
   * so `onNavigate` resolving does not mean the new content has arrived.
   */
  busy?: boolean;

  /**
   * The CMS URL, usually `OPTIMIZELY_CMS_URL`. Media on this host that fails to
   * load is retried with the preview token. Read once, when the component mounts.
   * @default the host the CMS communication injector script loads from
   */
  cmsUrl?: string;
};

/**
 * Listens for Optimizely CMS content saved events and triggers navigation/refresh,
 * once per save, after the CMS reports the change as ready.
 */
export const PreviewComponent: FunctionComponent<
  PropsWithChildren<PreviewComponentProps>
> = ({ onNavigate, refreshTimeout = 50, children, busy = false, cmsUrl }) => {
  const [isMaskVisible, setIsMaskVisible] = useState<boolean>(false);

  const [listener] = useState(createContentSavedListener);

  // Pushed on every render rather than passed to `start`, so the subscription
  // survives the inline arrow callers give for `onNavigate`.
  useEffect(() => {
    listener.update({
      onNavigate,
      refreshTimeout,
      onBusyChange: setIsMaskVisible,
      cmsUrl,
    });
  });

  useEffect(() => listener.start(), [listener]);

  return (isMaskVisible || busy) && children ? <>{children}</> : null;
};

/**
 * Reports the document height to the embedding page, so an iframe around a
 * preview can size itself to the component it is showing.
 *
 * Rendered by {@linkcode createComponentPreviewPage}; a page building its own
 * preview route can render it directly.
 */
export function PreviewHeightReporter() {
  useEffect(() => {
    // Nothing to tell when the page is not in a frame.
    if (window.parent === window) return;

    const postHeight = () => {
      const height = Math.ceil(document.documentElement.scrollHeight);
      window.parent.postMessage({ type: 'preview-height', height }, '*');
    };

    postHeight();

    const observer = new ResizeObserver(postHeight);
    observer.observe(document.documentElement);
    window.addEventListener('load', postHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener('load', postHeight);
    };
  }, []);

  return null;
}
