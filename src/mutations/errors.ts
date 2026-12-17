export type MutationErrorCode = "VALIDATION_ERROR" | "NOT_FOUND" | "CONFLICT";

export class MutationError extends Error {
  readonly code: MutationErrorCode;
  readonly errors?: string[];

  constructor(code: MutationErrorCode, message: string, errors?: string[]) {
    super(message);
    this.name = "MutationError";
    this.code = code;
    this.errors = errors;
  }

  static validation(message: string, errors?: string[]): MutationError {
    return new MutationError("VALIDATION_ERROR", message, errors);
  }

  static notFound(message: string): MutationError {
    return new MutationError("NOT_FOUND", message);
  }

  static conflict(message: string): MutationError {
    return new MutationError("CONFLICT", message);
  }
}
