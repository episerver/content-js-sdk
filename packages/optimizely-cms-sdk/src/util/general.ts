/** Wraps a single item in an array, leaving arrays as they are */
export const toArray = <T>(item: T[] | T): T[] => (Array.isArray(item) ? item : [item]);

/** Whether a value is a non-null object, arrays included */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
