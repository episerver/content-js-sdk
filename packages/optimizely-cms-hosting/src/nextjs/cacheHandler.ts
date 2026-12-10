import type {
  CacheHandlerValue,
  CacheHandler as NextCacheHandler,
} from 'next/dist/server/lib/incremental-cache/index.js';
import { createCacheStore } from '../shared/redis.js';
import { unique } from '../util/general.js';

type GetContext = Parameters<NextCacheHandler['get']>[1];
type SetContext = Parameters<NextCacheHandler['set']>[2];

// Pages and route handlers list their tags, including the implicit `_N_T_` path tags, in this header
const TAGS_HEADER = 'x-next-cache-tags';
const BUILD_FETCH_TTL_SECONDS = 60 * 60;
// Next.js's default expireTime; without a TTL, earlier deployments' keys would never expire
const DEFAULT_TTL_SECONDS = 365 * 24 * 60 * 60;

const store = createCacheStore('nextjs');

const tagKey = (tag: string) => `tags/${tag}`;

function headerTags(value: CacheHandlerValue['value']) {
  const header = value && 'headers' in value ? value.headers?.[TAGS_HEADER] : undefined;
  return typeof header === 'string' ? header.split(',') : [];
}

const contextTags = (context: GetContext) =>
  'tags' in context ? [...(context.tags ?? []), ...(context.softTags ?? [])] : [];

// Entry keys can change between Next.js versions, so invalidation stamps tags instead of deleting keys
async function markRevalidated(tags: string[]) {
  const now = Date.now();
  await Promise.all(
    unique(tags).map(tag => store.setOrThrow(tagKey(tag), now, DEFAULT_TTL_SECONDS)),
  );
}

async function lastRevalidated(tags: string[]) {
  const stamps = await Promise.all(
    unique(tags).map(tag => store.get<number>(tagKey(tag))),
  );
  return Math.max(0, ...stamps.map(it => it ?? 0));
}

/** Marks the cached page of a path as out of date, on every instance. */
export const invalidatePage = (path: string): Promise<void> =>
  markRevalidated([`_N_T_${path}`]);

/** Deletes every cached page of this deployment. */
export const clearPages = (): Promise<void> => store.clear();

function ttlFor(context: SetContext) {
  // `expire` rather than `revalidate`, so stale pages stay available for stale-while-revalidate
  if (!context.fetchCache) return context.cacheControl?.expire ?? DEFAULT_TTL_SECONDS;
  // Shared between workers during `next build` but never read at runtime
  if (context.isImplicitBuildTimeCache) return BUILD_FETCH_TTL_SECONDS;
  return DEFAULT_TTL_SECONDS;
}

// Next.js loads the handler from the module's default export
/**
 * Next.js `cacheHandler` that keeps ISR pages in the platform's Redis, so every
 * instance serves and revalidates the same entries.
 */
export default class CacheHandler implements NextCacheHandler {
  async get(key: string, context: GetContext): Promise<CacheHandlerValue | null> {
    const entry = await store.get<CacheHandlerValue>(key);
    if (!entry) return null;

    const tags = [...headerTags(entry.value), ...contextTags(context)];
    return (await lastRevalidated(tags)) > entry.lastModified ? null : entry;
  }

  async set(
    key: string,
    value: CacheHandlerValue['value'],
    context: SetContext,
  ): Promise<void> {
    await store.set(key, { value, lastModified: Date.now() }, ttlFor(context));
  }

  // Expires at once, also for revalidateTag(tag, profile), where Next.js would serve stale first
  async revalidateTag(tags: string | string[]): Promise<void> {
    await markRevalidated([tags].flat());
  }

  resetRequestCache(): void {}
}
