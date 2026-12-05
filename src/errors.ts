// Error classes and codes derived from Deadlock Mod Manager's @deadlock-mods/common; `code` values reach clients.

export enum GenericErrorCode {
  RUNTIME_ERROR = "RUNTIME_ERROR",
  VALIDATION_ERROR = "VALIDATION_ERROR",
  CONFIGURATION_ERROR = "CONFIGURATION_ERROR",
  PROVIDER_ERROR = "PROVIDER_ERROR",
}

export enum ApiErrorCode {
  REQUEST_ERROR = "API_REQUEST_ERROR",
  UNAUTHORIZED_ERROR = "API_UNAUTHORIZED_ERROR",
  FORBIDDEN_ERROR = "API_FORBIDDEN_ERROR",
  RATE_LIMIT_ERROR = "API_RATE_LIMIT_ERROR",
  ENTITY_NOT_FOUND = "API_ENTITY_NOT_FOUND",
}

export type ErrorCode = GenericErrorCode | ApiErrorCode;

export abstract class BaseError extends Error {
  abstract readonly code: ErrorCode;
  readonly originalError?: unknown;

  constructor(message: string, originalError?: unknown) {
    super(message);
    this.name = new.target.name;
    this.originalError = originalError;

    if (originalError instanceof Error && originalError.stack) {
      this.stack = originalError.stack;
    } else if (Error.captureStackTrace) {
      Error.captureStackTrace(this, new.target);
    }
  }
}

export class RuntimeError extends BaseError {
  readonly code = GenericErrorCode.RUNTIME_ERROR;

  constructor(message: string, originalError?: unknown) {
    super(`Runtime error: ${message}`, originalError);
  }
}

export class ValidationError extends BaseError {
  readonly code = GenericErrorCode.VALIDATION_ERROR;

  constructor(message: string, originalError?: unknown) {
    super(`Validation error: ${message}`, originalError);
  }
}

export class ConfigurationError extends BaseError {
  readonly code = GenericErrorCode.CONFIGURATION_ERROR;

  constructor(message: string, originalError?: unknown) {
    super(`Configuration error: ${message}`, originalError);
  }
}

export class ProviderError extends BaseError {
  readonly code = GenericErrorCode.PROVIDER_ERROR;

  constructor(message: string, originalError?: unknown) {
    super(`Provider error: ${message}`, originalError);
  }
}

export class UnauthorizedError extends BaseError {
  readonly code = ApiErrorCode.UNAUTHORIZED_ERROR;
  readonly status = 401;

  constructor(message = "Authentication required", originalError?: unknown) {
    super(message, originalError);
  }
}

export class ForbiddenError extends BaseError {
  readonly code = ApiErrorCode.FORBIDDEN_ERROR;
  readonly status = 403;

  constructor(message = "Forbidden", originalError?: unknown) {
    super(message, originalError);
  }
}

export class NotFoundError extends BaseError {
  readonly code = ApiErrorCode.ENTITY_NOT_FOUND;
  readonly status = 404;

  constructor(message = "Not found", originalError?: unknown) {
    super(message, originalError);
  }
}

export class RateLimitError extends BaseError {
  readonly code = ApiErrorCode.RATE_LIMIT_ERROR;
  readonly status = 429;

  constructor(message = "Too many failed attempts, try again later") {
    super(message);
  }
}

export class LimitReachedError extends BaseError {
  readonly code = ApiErrorCode.REQUEST_ERROR;
  readonly status = 409;
}

export class BugReportForwardError extends BaseError {
  readonly code = GenericErrorCode.PROVIDER_ERROR;
  readonly status = 502;

  constructor(
    message = "The bug report could not be delivered, try again later",
  ) {
    super(message);
  }
}

export class UnsupportedMediaTypeError extends BaseError {
  readonly code = ApiErrorCode.REQUEST_ERROR;
  readonly status = 415;
}
