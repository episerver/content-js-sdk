/** Wraps a single item in an array, leaving arrays as they are */
export const toArray = <T>(item: T[] | T): T[] => (Array.isArray(item) ? item : [item]);

/** Splits a list into consecutive groups of at most `size` items */
export const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

/** Whether a value is a non-null object, arrays included */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
