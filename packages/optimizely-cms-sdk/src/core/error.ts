/** Super-class for errors raised by the framework-agnostic core (forms, preview) */
export class OptimizelyCoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OptimizelyCoreError';
  }
}
