/** Base class for errors thrown by the hosting package. */
export class OptimizelyHostingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OptimizelyHostingError';
  }
}
