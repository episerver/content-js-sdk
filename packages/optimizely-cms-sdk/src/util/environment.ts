/** Whether the code runs in the development environment */
export const isDev = (): boolean =>
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';
