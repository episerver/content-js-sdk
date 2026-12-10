/** Base class for errors thrown by create-app. */
export class OptimizelyCreateAppError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OptimizelyCreateAppError';
  }
}
