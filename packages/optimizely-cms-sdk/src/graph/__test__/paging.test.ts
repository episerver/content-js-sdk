import { describe, expect, test } from 'vitest';
import { fetchAllPages } from '../paging.js';

const pageOf = (skip: number, limit: number, total: number) => ({
  total,
  items: Array.from(
    { length: Math.min(limit, total - skip) },
    (_, index) => skip + index,
  ),
});

describe('fetchAllPages', () => {
  test('requests at most five pages at once, in order', async () => {
    let inFlight = 0;
    let maxInFlight = 0;

    const result = await fetchAllPages(async ({ skip, limit }) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 1));
      inFlight -= 1;
      return pageOf(skip, limit, 1250);
    }, Infinity);

    expect(maxInFlight).toBe(5);
    expect(result).toEqual(Array.from({ length: 1250 }, (_, index) => index));
  });

  test('stops at maxItems', async () => {
    const result = await fetchAllPages(
      async ({ skip, limit }) => pageOf(skip, limit, 1250),
      250,
    );

    expect(result).toHaveLength(250);
  });

  test('returns null when the first page reports a missing parent', async () => {
    expect(await fetchAllPages(async () => null, Infinity)).toBeNull();
  });
});
